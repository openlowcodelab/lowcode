using System.Buffers.Binary;
using System.Globalization;
using System.Text;

namespace H.Education.Application.Speech;

/// <summary>
/// Edge 在线朗读的 Sec-MS-GEC v2 令牌。
/// 微软 2026-10 改过鉴权：旧算法（SHA256(Windows ticks + 固定 salt)）+ 旧版本号一律 403，
/// 现在要发 "2-大版本号"，令牌本身是 "&lt;16位十六进制&gt;-&lt;64位十六进制&gt;" 两段拼起来的。
/// 64 位那段看着像 SHA-256，但初始状态、第 15 个轮常量、以及填充长度都被改过（不是标准哈希），
/// 所以不能拿 SHA256.HashData 代替；16 位那段是微软私有的 CS64 混合。
/// 这里逐函数对齐 edge-tts 7.4.2 的 drm.py，改动请一并回归参考向量。
/// </summary>
internal static class EdgeSecMsGec
{
    /// <summary>Edge 客户端固定携带的 TrustedClientToken，同时也参与哈希</summary>
    public const string TrustedClientToken = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";

    /// <summary>伪装的 Edge/Chromium 版本，同时决定 Sec-MS-GEC-Version 与 User-Agent</summary>
    public const string ChromiumVersion = "143.0.3650.75";

    public const string SecMsGecVersion = $"2-{ChromiumVersion}";

    /// <summary>Unix 秒 → Windows 文件时间的秒差（1601-01-01）</summary>
    private const double WinEpochSeconds = 11644473600.0;

    private const uint Sha256Adjustment = 0xC9DC06A7;
    private const uint Sigma0Adjustment = 0x059C0B80;
    private const uint Sigma1Adjustment = 0x000B92C0;
    private const uint Cs64Factor = 0x82893933;
    private const uint Cs64Adjustment0 = 0xF2F90B1A;
    private const uint Cs64Adjustment1 = 0x0B1A0000;

    private static readonly uint[] Sha256Initial =
    [
        0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A,
        0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19
    ];

    // 被替换过的 working state，标准 SHA-256 用的是 Sha256Initial
    private static readonly uint[] Sha256State =
    [
        0xFD9FBEA2, 0x91243CE7, 0xBE499094, 0xCD2E1E0A,
        0x6C006F49, 0x04BD35AB, 0xFEB0A7E4, 0x03EFFBD2
    ];

    private static readonly uint[] ScheduleSeeds =
    [
        0xEB24BF9E, 0x1558691F, 0xA0C09EE2, 0x0CFA32BA, 0xA622EE8C, 0xD1DD9491, 0xC0DD25A0,
        0xF9E70AB6, 0xF0C31573, 0x7058CE4E, 0x7188E606, 0x00E5AB33, 0xD258B060, 0x72766564
    ];

    private static readonly uint[] RoundConstants =
    [
        0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5,
        0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174,
        0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA,
        0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967,
        0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85,
        0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070,
        0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3,
        0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2
    ];

    // 首轮从第 14 个常量接着跑，那个位置被换成了 Sha256Adjustment
    private static readonly uint[] BlockConstants = CreateBlockConstants();

    private static readonly (uint Coefficient, uint Offset)[] Cs64Coefficients =
    [
        (0xE82E91B1, 0xB32700D0), (0x44DE24C6, 0x88DFF51D), (0x3BEB65BC, 0x29514038), (0xC89C5933, 0xB328CBDF),
        (0x8D1EC211, 0xD405B4D5), (0x314EF5D5, 0x26E55F3C), (0xE92491B1, 0x607801C6), (0xF0A5B9D5, 0x82B2C1FB),
        (0x06064CF3, 0xFA51A3DA), (0xDA79FA60, 0x207CC464), (0xBED20560, 0x3C3C74F3), (0x89F9C9F8, 0xD2D14B61),
        (0x35FA38C6, 0xBB04A2C1), (0xCB49E3C6, 0xC5626167)
    ];

    /// <summary>按当前时间生成令牌（时钟偏差由调用方叠加）</summary>
    public static string Generate(double unixSeconds)
    {
        unchecked
        {
            // 时间戳向下取整到 5 分钟窗口，再换成 100 纳秒tick，最后拼上固定 token
            var ticks = unixSeconds + WinEpochSeconds;
            ticks -= ticks % 300.0;
            ticks *= 10000000.0;

            var input = Encoding.ASCII.GetBytes(
                $"{ticks.ToString("F0", CultureInfo.InvariantCulture)}{TrustedClientToken}");

            var digest = Sha256Digest(input);
            var (swapLast, swapAcc) = Cs64Digest(input, digest);

            return $"{LE32(swapLast)}{LE32(swapAcc)}-{Convert.ToHexString(digest)}";
        }
    }

    private static uint[] CreateBlockConstants()
    {
        var constants = (uint[])RoundConstants.Clone();
        constants[14] = Sha256Adjustment;
        return constants;
    }

    private static string LE32(uint value)
    {
        var bytes = new byte[4];
        BinaryPrimitives.WriteUInt32LittleEndian(bytes, value);
        return Convert.ToHexString(bytes);
    }

    private static uint Rotr(uint value, int count) => (value >> count) | (value << (32 - count));

    private static uint Rol16(uint value) => (value << 16) | (value >> 16);

    private static uint Sigma0(uint value) =>
        (value >> 7) ^ (value << 25) ^ (value >> 18) ^ (value << 14) ^ (value >> 3);

    private static uint Sigma1(uint value) =>
        (value >> 17) ^ (value << 15) ^ (value >> 19) ^ (value << 13) ^ (value >> 10);

    /// <summary>
    /// 把消息摘要部分扩展成 64 个字。
    /// Python 里移位结果是大整数，但只参与 XOR 与加法，取低 32 位等价，所以直接用 uint 溢出。
    /// </summary>
    private static void ExpandSchedule(uint[] words, int first = 16)
    {
        unchecked
        {
            for (var i = first; i < 64; i++)
            {
                var sigma1 = Sigma1(words[i - 2]);
                var sigma0 = Sigma0(words[i - 15]);
                words[i] = sigma1 + words[i - 7] + sigma0 + words[i - 16];
            }
        }
    }

    /// <summary>
    /// 跑 SHA-256 轮函数。firstRound 不为 0 时是「从第 14 轮中途续跑」的特化路径，
    /// 前几轮用普通写法补齐到 8 的倍数，之后按 8 轮一组展开（组内寄存器顺序会轮换）。
    /// </summary>
    private static uint[] Rounds(uint[] state, uint[] words, int firstRound)
    {
        unchecked
        {
            var a = state[0];
            var b = state[1];
            var c = state[2];
            var d = state[3];
            var e = state[4];
            var f = state[5];
            var g = state[6];
            var h = state[7];

            var constants = firstRound == 14 ? BlockConstants : RoundConstants;
            var aligned = Math.Min(64, (firstRound + 7) / 8 * 8);

            for (var i = firstRound; i < aligned; i++)
            {
                var t1 = h + (Rotr(e, 6) ^ Rotr(e, 11) ^ Rotr(e, 25)) + (g ^ (e & (f ^ g))) + constants[i] + words[i];
                var t2 = (Rotr(a, 2) ^ Rotr(a, 13) ^ Rotr(a, 22)) + ((a & b) | (c & (a | b)));
                var nextA = t1 + t2;
                var nextE = d + t1;
                (a, b, c, d, e, f, g, h) = (nextA, a, b, c, nextE, e, f, g);
            }

            for (var i = aligned; i < 64; i += 8)
            {
                var t1 = h + (Rotr(e, 6) ^ Rotr(e, 11) ^ Rotr(e, 25)) + (g ^ (e & (f ^ g))) + constants[i] + words[i];
                d += t1;
                h = t1 + (Rotr(a, 2) ^ Rotr(a, 13) ^ Rotr(a, 22)) + ((a & b) | (c & (a | b)));

                t1 = g + (Rotr(d, 6) ^ Rotr(d, 11) ^ Rotr(d, 25)) + (f ^ (d & (e ^ f))) + constants[i + 1] + words[i + 1];
                c += t1;
                g = t1 + (Rotr(h, 2) ^ Rotr(h, 13) ^ Rotr(h, 22)) + ((h & a) | (b & (h | a)));

                t1 = f + (Rotr(c, 6) ^ Rotr(c, 11) ^ Rotr(c, 25)) + (e ^ (c & (d ^ e))) + constants[i + 2] + words[i + 2];
                b += t1;
                f = t1 + (Rotr(g, 2) ^ Rotr(g, 13) ^ Rotr(g, 22)) + ((g & h) | (a & (g | h)));

                t1 = e + (Rotr(b, 6) ^ Rotr(b, 11) ^ Rotr(b, 25)) + (d ^ (b & (c ^ d))) + constants[i + 3] + words[i + 3];
                a += t1;
                e = t1 + (Rotr(f, 2) ^ Rotr(f, 13) ^ Rotr(f, 22)) + ((f & g) | (h & (f | g)));

                t1 = d + (Rotr(a, 6) ^ Rotr(a, 11) ^ Rotr(a, 25)) + (c ^ (a & (b ^ c))) + constants[i + 4] + words[i + 4];
                h += t1;
                d = t1 + (Rotr(e, 2) ^ Rotr(e, 13) ^ Rotr(e, 22)) + ((e & f) | (g & (e | f)));

                t1 = c + (Rotr(h, 6) ^ Rotr(h, 11) ^ Rotr(h, 25)) + (b ^ (h & (a ^ b))) + constants[i + 5] + words[i + 5];
                g += t1;
                c = t1 + (Rotr(d, 2) ^ Rotr(d, 13) ^ Rotr(d, 22)) + ((d & e) | (f & (d | e)));

                t1 = b + (Rotr(g, 6) ^ Rotr(g, 11) ^ Rotr(g, 25)) + (a ^ (g & (h ^ a))) + constants[i + 6] + words[i + 6];
                f += t1;
                b = t1 + (Rotr(c, 2) ^ Rotr(c, 13) ^ Rotr(c, 22)) + ((c & d) | (e & (c | d)));

                t1 = a + (Rotr(f, 6) ^ Rotr(f, 11) ^ Rotr(f, 25)) + (h ^ (f & (g ^ h))) + constants[i + 7] + words[i + 7];
                e += t1;
                a = t1 + (Rotr(b, 2) ^ Rotr(b, 13) ^ Rotr(b, 22)) + ((b & c) | (d & (b | c)));
            }

            return [a, b, c, d, e, f, g, h];
        }
    }

    /// <summary>
    /// 摘要的初始状态：把输入的头部 7 字节塞进第 15、16 个字，再从第 14 轮续跑到第 64 轮。
    /// 前面的消息字全被填 0，所以这套 schedule 是硬编码推导出来的，不能按标准 SHA-256 补全。
    /// </summary>
    private static uint[] Sha256Init(byte[] data)
    {
        unchecked
        {
            var words = new uint[64];
            words[14] = (uint)((data[0] << 16) | (data[1] << 8) | data[2]);
            words[15] = (uint)((data[3] << 24) | (data[4] << 16) | (data[5] << 8) | data[6]);

            for (var i = 16; i < 30; i++)
            {
                var value = ScheduleSeeds[i - 16] + (i == 16 ? Sigma1(words[i - 2]) ^ Sigma1Adjustment : Sigma1(words[i - 2]));
                if (i - 7 >= 14)
                {
                    value += words[i - 7];
                }

                if (i - 15 >= 14)
                {
                    value += i == 29 ? Sigma0(words[i - 15]) ^ Sigma0Adjustment : Sigma0(words[i - 15]);
                }

                words[i] = value;
            }

            words[30] = Sigma1(words[28]) + words[23] + Sigma0(words[15]) + words[14]
                        + Sha256Adjustment - RoundConstants[14];

            ExpandSchedule(words, 31);

            var working = Rounds(Sha256State, words, 14);
            var result = new uint[8];
            for (var i = 0; i < 8; i++)
            {
                result[i] = Sha256Initial[i] + working[i];
            }

            return result;
        }
    }

    /// <summary>非标准的 SHA-256 变体：长度字段带 57 字节偏移，填充位置也按它算</summary>
    private static byte[] Sha256Digest(byte[] data)
    {
        if (data.Length < 7)
        {
            throw new ArgumentException("令牌原文至少要 7 字节", nameof(data));
        }

        var length = 57 + data.Length;
        // Python 的 % 恒非负，C# 的 % 会跟着被除数符号，这里手动归一化
        var zeroes = (int)(((55 - length) % 64 + 64) % 64);

        var body = data.AsSpan(7);
        var padded = new byte[body.Length + 1 + zeroes + 8];
        body.CopyTo(padded);
        padded[body.Length] = 0x80;
        BinaryPrimitives.WriteUInt64BigEndian(padded.AsSpan(padded.Length - 8), (ulong)length * 8);

        var state = Sha256Init(data[..7]);
        var words = new uint[64];
        for (var offset = 0; offset + 64 <= padded.Length; offset += 64)
        {
            for (var i = 0; i < 16; i++)
            {
                words[i] = BinaryPrimitives.ReadUInt32BigEndian(padded.AsSpan(offset + i * 4, 4));
            }

            ExpandSchedule(words);

            var working = Rounds(state, words, 0);
            for (var i = 0; i < 8; i++)
            {
                state[i] += working[i];
            }
        }

        var digest = new byte[32];
        for (var i = 0; i < 8; i++)
        {
            BinaryPrimitives.WriteUInt32BigEndian(digest.AsSpan(i * 4, 4), state[i]);
        }

        return digest;
    }

    private static uint[] WordsLe4Even(ReadOnlySpan<byte> data)
    {
        var padded = new byte[(data.Length + 3) & ~3];
        data.CopyTo(padded);

        var wordCount = padded.Length / 4;
        var count = (wordCount + 1) & ~1;
        var words = new uint[count];
        for (var i = 0; i < wordCount; i++)
        {
            words[i] = BinaryPrimitives.ReadUInt32LittleEndian(padded.AsSpan(i * 4, 4));
        }

        return words;
    }

    /// <summary>CS64：拿摘要头 8 字节当密钥，对原文做两轮乘加混合，输出 64 位</summary>
    private static (uint SwapLast, uint SwapAcc) Cs64Digest(byte[] data, byte[] digest)
    {
        unchecked
        {
            var keyA = BinaryPrimitives.ReadUInt32LittleEndian(digest.AsSpan(0, 4)) | 1;
            var keyB = BinaryPrimitives.ReadUInt32LittleEndian(digest.AsSpan(4, 4)) | 1;
            var factorA = Cs64Factor * keyA;
            var factorB = Cs64Factor * keyB;

            var terms = new List<uint>(Cs64Coefficients.Length + 16);
            var offsets = new List<uint>(Cs64Coefficients.Length + 16);
            for (var i = 0; i < Cs64Coefficients.Length; i++)
            {
                terms.Add(Cs64Coefficients[i].Coefficient * (i % 2 == 0 ? factorA : factorB));
                offsets.Add(Cs64Coefficients[i].Offset);
            }

            var prefixed = new byte[data.Length + 1];
            data.CopyTo(prefixed, 1);
            var words = WordsLe4Even(prefixed);
            for (var i = 0; i < words.Length; i++)
            {
                var even = i % 2 == 0;
                var term = words[i] * (even ? keyA : keyB);
                var offset = Rol16(words[i]) * (even ? 0xEF0569FBu : 0xC31713DBu);
                if (i == 0)
                {
                    term += Cs64Adjustment0 * factorA;
                    offset += Cs64Adjustment1;
                }

                terms.Add(term);
                offsets.Add(offset);
            }

            uint swapAcc = 0;
            uint swapLast = 0;
            uint state = 0;
            uint acc = 0;
            for (var i = 0; i < terms.Count; i += 2)
            {
                var x = terms[i];
                var y = terms[i + 1];

                var t = Rol16(offsets[i] + x);
                var q = 0x76F50F34u * t;
                swapAcc += 0xC3EFEA97u * Rol16(q) + q;

                t = Rol16(offsets[i + 1] + y);
                q = 0x1881CE3Cu * t;
                swapLast = 0x35BD1EC9u * Rol16(q) + q;
                swapAcc += swapLast;

                state = keyA * state + x;
                state = 0xCF98B111u * Rol16(state);
                state = 0x87085B9Fu * Rol16(state);
                state = 0x12CEB96Du * Rol16(state);
                state = 0x257E1D83u * Rol16(state);
                acc += state;

                t = keyB * state + y;
                t = 0xA27416F5u * Rol16(t);
                t = 0xD38396FFu * Rol16(t);
                state = 0xBFA49F69u * Rol16(0x7C932B89u * Rol16(t));
                acc += state;
            }

            return (swapLast ^ state, swapAcc ^ acc);
        }
    }
}
