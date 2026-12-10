namespace H.MiniGame.Web.Components;

/// <summary>
/// 路段种类。官方登山赛车的赛道是一段段有明确形状的段子拼起来的（缓丘、长坡、起跳台、
/// 搓板路、深沟、石台阶……），而不是一条连续正弦波，所以这里按段子生成再采样成高度表。
/// </summary>
public enum SegKind
{
    Pad,
    Roll,
    Climb,
    Down,
    Plateau,
    Ramp,
    Whoop,
    Ditch,
    Gap,
    Ledge
}

/// <summary>
/// 一段地貌。LipX / LipY / LipAngle 是起跳点与起跳坡度（金币按它摆成抛物线引导线），
/// FloorY 是沟底或台顶高度，供补给摆放与提示文案使用。
/// </summary>
public sealed record SegFeature(SegKind Kind, double X0, double X1, double LipX, double LipY, double LipAngle, double FloorY);

/// <summary>
/// 生成后只读的赛道高度表：物理与渲染都查同一张表，保证「看到的坡」就是「开上去的坡」。
/// 同一场地 + 同一难度恒定复现，跑熟路线之后再冲成绩才有意义。
/// </summary>
public sealed class HillClimbTerrain
{
    public const double Step = 5;
    public const double Origin = -160;
    public const double StartHeight = 120;

    /// <summary>基准振幅：一段缓丘高约 80 单位（2 m），起跳台与长坡在它之上再放大</summary>
    private const double AmpUnit = 80;

    /// <summary>常态坡度上限（tan 值）。车身姿态是靠弹簧追两轮连线角的，坡太陡车身追不上，一上手就翻</summary>
    private const double SoftSlope = 0.60;

    /// <summary>石台阶与断崖允许更陡一点，但也只到这里。再陡车就只能靠冲量硬闯，停在台阶下就再也上不去</summary>
    private const double HardSlope = 0.75;

    /// <summary>标称飞越距离（世界单位）：限速车以约 38° 起跳、按空中轻重力算出的射程，深沟宽度按它来留余量</summary>
    private const double NominalJump = 190;

    private readonly double[] _h;
    private readonly (double X0, double X1)[] _gaps;

    public HillClimbTerrain(double[] heights, IReadOnlyList<SegFeature> features, (double X0, double X1)[] gaps)
    {
        _h = heights;
        Features = features;
        _gaps = gaps;
    }

    public IReadOnlyList<SegFeature> Features { get; }

    /// <summary>深沟的致死区间：近侧沟沿到沟底尽头。远侧缓坡不在区间里，冲浅了还爬得出来</summary>
    public (double X0, double X1)[] Gaps => _gaps;
    public int Last => _h.Length - 1;
    public double XAt(int i) => Origin + Math.Clamp(i, 0, Last) * Step;
    public double YAt(int i) => _h[Math.Clamp(i, 0, Last)];
    public int IndexAt(double x) => Math.Clamp((int)Math.Round((x - Origin) / Step), 0, Last);

    public double HeightAt(double x)
    {
        var f = (x - Origin) / Step;
        if (f <= 0) return _h[0];
        if (f >= Last) return _h[Last];
        var i = (int)f;
        var t = f - i;
        return _h[i] + (_h[i + 1] - _h[i]) * t;
    }

    /// <summary>车落进沟底就算摔进深沟，这一段必须踩着起跳台飞过去</summary>
    public bool InGap(double x)
    {
        for (var i = 0; i < _gaps.Length; i++)
        {
            if (x > _gaps[i].X0 && x < _gaps[i].X1) return true;
        }

        return false;
    }

    /// <summary>
    /// 按场地特征串生成赛道。terrainScale 来自难度，trackLen 是终点线的世界坐标，
    /// 终点前铺一段平地收尾，免得冲线瞬间被地形绊倒。
    /// risk 来自关卡序号：它把深沟、起跳台这些危险段子往前挪并加密，但不动沟宽与台唇角度，
    /// 所以第 1 关和最后一关飞同一条沟的余量是一样的 —— 难度只该来自「沟更多」，不该来自「飞不过去」。
    /// </summary>
    public static HillClimbTerrain Build(HillClimbContent.MapDef map, double terrainScale, double trackLen, int seed, double risk = 1.0)
    {
        var rnd = new Random(seed);
        risk = Math.Clamp(risk, 0.6, 1.6);
        var ys = new List<double> { StartHeight };
        var features = new List<SegFeature>();
        var gaps = new List<(double X0, double X1)>();
        var pool = ParseKinds(map.Kinds);

        var amp = Math.Max(26, map.Amp * terrainScale * AmpUnit);
        var len = 1 / Math.Max(0.45, map.Freq);
        var jump = NominalJump * (map.Gravity < 0.6 ? 1.6 : 1);   // 月面飞得远，沟也能挖得更宽
        var gentle = terrainScale < 0.9;                          // 简单档：深沟更晚出现、也更窄
        var x = Origin;
        var lastY = StartHeight;
        var last = SegKind.Pad;
        var lastGapX = double.MinValue;

        Run(320, static (h0, _) => h0);
        Add(SegKind.Pad, Origin, x, x, lastY);

        while (x < trackLen + 1100)
        {
            // 收尾平地；再按当前海拔把线路拽回合理区间，免得一路往下掉
            var kind = x > trackLen - 540 ? SegKind.Pad
                : lastY > 430 ? SegKind.Down
                : lastY < 70 ? SegKind.Climb
                : Pick(Math.Clamp(x / Math.Max(1, trackLen), 0, 1));

            if (kind == SegKind.Pad)
            {
                Run(Math.Min(300, trackLen + 1100 - x), static (h0, _) => h0);
                last = SegKind.Plateau;
                continue;
            }

            switch (kind)
            {
                case SegKind.Roll:
                {
                    // 波长决定坡度：波长拉到 400+ 单位，波高再按坡度预算封顶，缓丘才不会变成锯齿
                    var l = Rnd(540, 780) * len;
                    var wave = Rnd(430, 640) * len;
                    var kicks = Math.Max(1, (int)Math.Round(l / wave));
                    var d = Math.Min(Rnd(0.2, 0.8) * amp, l * SoftSlope / 1.5);
                    var hh = Math.Min(amp * 0.62, Budget(wave, SoftSlope));
                    var phase = Rnd(0, 6.283);
                    var h0 = lastY;
                    Run(l, (_, t) => h0 + d * Smooth(t) + hh * Math.Sin(Math.PI * t) * Math.Sin(kicks * 6.283 * t + phase));
                    Add(SegKind.Roll, x - l, x, x, lastY);
                    break;
                }

                case SegKind.Climb:
                {
                    var l = Rnd(460, 700) * len;
                    var d = Math.Min(Rnd(1.2, 2.0) * amp, l * SoftSlope / 1.5);
                    var h0 = lastY;
                    Run(l, (_, t) => h0 + d * Smooth(t) + Math.Min(9, amp * 0.09) * Math.Sin(t * 15));
                    Add(SegKind.Climb, x - l, x, x, lastY, Math.Atan(1.5 * d / l), lastY);
                    break;
                }

                case SegKind.Down:
                {
                    var l = Rnd(440, 660) * len;
                    var d = Math.Min(Rnd(1.0, 1.7) * amp, l * SoftSlope / 1.5);
                    var h0 = lastY;
                    Run(l, (_, t) => h0 - d * Smooth(t) + Math.Min(7, amp * 0.07) * Math.Sin(t * 13));
                    Add(SegKind.Down, x - l, x, x - l * 0.55, h0 - d * 0.7, -Math.Atan(1.5 * d / l), lastY);
                    break;
                }

                case SegKind.Plateau:
                {
                    var l = Rnd(250, 430);
                    var h0 = lastY;
                    Run(l, (_, t) => h0 + Math.Min(5, amp * 0.05) * Math.Sin(t * 8));
                    Add(SegKind.Plateau, x - l, x, x - l * 0.5, h0, 0, h0);
                    break;
                }

                case SegKind.Ramp:
                {
                    EmitRamp(Rnd(250, 330), Rnd(1.0, 1.5) * amp, true);
                    break;
                }

                case SegKind.Whoop:
                {
                    // 搓板路：波长远大于轴距，车身跟不上、只有轮子在跳，这才是它该有的手感
                    var l = Rnd(600, 860) * len;
                    var wave = Rnd(260, 360);
                    var bumps = Math.Clamp((int)Math.Round(l / wave), 2, 8);
                    var hh = Math.Min(amp * 0.42, Budget(wave, SoftSlope * 0.75));
                    var h0 = lastY;
                    Run(l, (_, t) => h0 + hh * Math.Abs(Math.Sin(bumps * Math.PI * t)) * Math.Sin(Math.PI * t));
                    Add(SegKind.Whoop, x - l, x, x, lastY, 0, h0);
                    break;
                }

                case SegKind.Ditch:
                {
                    var l = Rnd(380, 560) * len;
                    var d = Math.Min(amp * Rnd(0.9, 1.4), l * SoftSlope / Math.PI);
                    var h0 = lastY;
                    Run(l, (_, t) => h0 - d * Math.Sin(Math.PI * t));
                    Add(SegKind.Ditch, x - l, x, x - l * 0.5, h0 - d, 0, h0 - d);
                    break;
                }

                case SegKind.Gap:
                {
                    // 助跑平段：沟前必须先铺一段平路，车才攒得出速度，不然上台唇时已经掉光了
                    Run(Rnd(220, 320), static (h0, _) => h0);
                    // 沟沿就是台唇：起跳角不浪费。近侧壁做得很陡（只能飞过去），
                    // 远侧做成缓坡，只要没掉进沟底就还开得上来，不至于一个失误直接断送整局
                    EmitRamp(Rnd(200, 260), Rnd(1.5, 2.0) * amp, false, 0.82);   // 沟前的台唇更陡，专门用来把车抛出去
                    var lipX = x;
                    var lipY = lastY;
                    var depth = Math.Clamp(amp * 2.5, 200, 330);
                    var wall = depth / 3.6;
                    var hole = Math.Max(55, jump * (gentle ? 0.45 : 0.62) - wall);
                    var back = depth / 0.5;   // 远侧只做 27° 缓坡：冲浅了的车还爬得出来，不至于滑回沟底
                    // 台唇之后立刻就是沟沿：留一段平台会把坡角抹平，车就成了平抛直接掉进沟里
                    var a0 = lipX + 6;
                    var a2 = a0 + wall + hole;
                    var a3 = a2 + back;
                    var total = a3 + 70 - lipX;
                    var h0 = lastY;
                    Run(total, (_, t) =>
                    {
                        var px = lipX + t * total;
                        if (px < a0) return h0;
                        if (px < a0 + wall) return h0 - depth * Smooth((px - a0) / wall);
                        if (px < a2) return h0 - depth + depth * 0.04 * Math.Sin(px * 0.05);
                        if (px < a3) return h0 - depth * (1 - Smooth((px - a2) / back));
                        return h0;
                    });
                    gaps.Add((a0 - 6, a2));
                    Add(SegKind.Gap, lipX, x, lipX, lipY, features[^1].LipAngle, h0 - depth);
                    EmitLandingApron();
                    lastGapX = lipX;
                    break;
                }

                case SegKind.Ledge:
                {
                    var l = Rnd(220, 320);
                    // 抬升段占一半长度、按常态坡度封顶：台阶是拿来颠车的，不是拿来把车弹成 40° 仰角
                    var step = l * 0.5;
                    var d = Math.Min(amp * Rnd(0.5, 0.9), step * SoftSlope / 1.5);
                    var h0 = lastY;
                    Run(l, (_, t) => h0 + d * Smooth(Math.Min(1, t / 0.5)));
                    Add(SegKind.Ledge, x - l, x, x - l * 0.5, h0 + d, Math.Atan(d / step), lastY);
                    break;
                }
            }
        }

        // 收尾跑道：一个长段子跨过冲线点时，终点可能正好立在半山坡上，低功率车根本爬不到。
        // 把冲线前 200 单位逐渐收平到这条线的高度，并撤掉越过它的深沟判定 —— 地形都压平了，
        // 留着区间就成了「平地上的隐形死亡区」，车一开过去直接判掉沟
        var apron = trackLen - 560;
        var iFlat = Index(apron);
        var hFlat = ys[iFlat];
        var blend = Math.Max(2, (int)Math.Round(200 / Step));
        for (var i = iFlat + 1; i < ys.Count; i++)
            ys[i] += (hFlat - ys[i]) * Smooth(Math.Min(1, (i - iFlat) / (double)blend));
        gaps.RemoveAll(g => g.X1 > apron - 40);
        features.RemoveAll(f => f.X0 > apron - 40);

        // 兜底限速：深沟内壁本来就必须飞过去、不参与，其余路段保证轮子追得上
        var exempt = features.Where(f => f.Kind == SegKind.Gap)
            .Select(f => (I0: Math.Max(0, Index(f.X0) - 1), I1: Index(f.X1) + 1))
            .ToArray();
        for (var i = 1; i < ys.Count; i++)
        {
            var skip = false;
            for (var k = 0; k < exempt.Length; k++)
            {
                if (i >= exempt[k].I0 && i <= exempt[k].I1) { skip = true; break; }
            }
            if (skip) continue;

            var maxStep = HardSlope * Step;
            var d = ys[i] - ys[i - 1];
            if (d > maxStep) ys[i] = ys[i - 1] + maxStep;
            else if (d < -maxStep) ys[i] = ys[i - 1] - maxStep;
        }

        return new HillClimbTerrain([.. ys], features, [.. gaps]);

        void Run(double length, Func<double, double, double> shape)
        {
            var n = Math.Max(2, (int)Math.Round(length / Step));
            var h0 = lastY;
            for (var k = 1; k <= n; k++)
            {
                x += Step;
                lastY = shape(h0, k / (double)n);
                ys.Add(lastY);
            }
        }

        /// <summary>起跳台：坡度越往上越陡（t^1.8），台唇最陡但封顶在 38° 左右。
        /// apron=true 时台唇后接一段下坡再铺平地当落地缓冲区；接深沟时不断开，台唇直接是沟沿</summary>
        void EmitRamp(double l, double rise, bool apron, double lipSlope = 0.62)
        {
            var x0 = x;
            var h0 = lastY;
            rise = Math.Min(rise, l * lipSlope / 1.8);   // 台唇坡度封顶：再陡车就爬不上去，冲台时会把速度掉光
            Run(l, (_, t) => h0 + rise * Math.Pow(t, 1.8));
            var lipX = x;
            var lipY = lastY;
            var lipAngle = Math.Atan(1.8 * rise / l);
            if (apron)
            {
                var back = Math.Max(210, rise * 2.4);
                Run(back, (_, t) => lipY - rise * 0.9 * Smooth(t));
                Run(Rnd(160, 260), (_, _) => lipY - rise * 0.9);
            }

            Add(SegKind.Ramp, x0, x, lipX, lipY, lipAngle, h0);
        }

        void Add(SegKind kind, double x0, double x1, double lipX, double lipY, double lipAngle = 0, double floorY = 0)
        {
            features.Add(new SegFeature(kind, x0, x1, lipX, lipY, lipAngle, floorY));
            last = kind;
        }

        /// <summary>飞越段之后紧接一段下坡缓冲：车从台唇飞出来是抬头再栽下的姿态，
        /// 对面沿直接是平地的话落点姿态对不上，很容易栽进沟里</summary>
        void EmitLandingApron()
        {
            var h0 = lastY;
            Run(Rnd(220, 330), (_, t) => h0 - amp * 0.3 * Smooth(t));
        }

        SegKind Pick(double p)
        {
            // 同一条赛道进度点，关卡越靠后算得越「深」：深沟与起跳台因此提前登场
            var deep = Math.Clamp(p * risk, 0, 1);
            var bag = new List<SegKind>();
            foreach (var (kind, weight) in pool)
            {
                var w = weight;
                if (kind == last && kind is not SegKind.Roll and not SegKind.Plateau) w = 0;
                if (x < 760 && kind is not SegKind.Roll and not SegKind.Plateau and not SegKind.Climb and not SegKind.Down) w = 0;
                if (kind == SegKind.Ramp && deep < 0.14) w = 0;
                if (kind == SegKind.Gap && (deep < 0.36 || x - lastGapX < 2000 / risk)) w = 0;
                if (kind == SegKind.Whoop && deep < 0.1) w = 0;
                if (kind == SegKind.Ledge && deep < 0.22) w = 0;
                if (kind is SegKind.Climb or SegKind.Ramp && lastY > 360) w = Math.Max(0, w - 2);
                if (kind is SegKind.Down or SegKind.Ditch && lastY < 120) w = Math.Max(0, w - 2);
                // 高关卡给还没被门槛挡掉的危险段子加一格权重：赛道读起来更凶，但每个段子本身都过得去
                if (risk > 1.15 && w > 0 && kind is SegKind.Ramp or SegKind.Whoop or SegKind.Ditch or SegKind.Gap or SegKind.Ledge) w++;
                for (var i = 0; i < w; i++) bag.Add(kind);
            }

            return bag.Count == 0 ? SegKind.Roll : bag[rnd.Next(bag.Count)];
        }

        double Rnd(double min, double max) => min + rnd.NextDouble() * (max - min);
        int Index(double at) => Math.Clamp((int)Math.Round((at - Origin) / Step), 0, ys.Count - 1);
    }

    private static double Smooth(double t) => t * t * (3 - 2 * t);

    /// <summary>给定波长与允许的坡度，反出这个波最多能有多高（sin 波的最大斜率是 2π·A / 波长）</summary>
    private static double Budget(double waveLen, double maxSlope) => maxSlope * waveLen / (2 * Math.PI);

    /// <summary>把 "roll:3,climb:2" 这样的特征串解析成带权重的段子池</summary>
    private static List<(SegKind Kind, int Weight)> ParseKinds(string spec)
    {
        var pool = new List<(SegKind, int)>();
        foreach (var item in spec.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var bits = item.Split(':', 2);
            if (!Enum.TryParse<SegKind>(bits[0], true, out var kind)) continue;
            var weight = bits.Length > 1 && int.TryParse(bits[1], out var w) ? Math.Clamp(w, 1, 9) : 1;
            pool.Add((kind, weight));
        }

        return pool.Count > 0 ? pool : [(SegKind.Roll, 3), (SegKind.Plateau, 2), (SegKind.Climb, 2)];
    }
}
