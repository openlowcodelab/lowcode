namespace H.MiniGame.Web.Components;

/// <summary>物理层抛给画面层的事件：物理只负责算，音效、尘土与奖励由画面层按事件放</summary>
public enum PhysEventKind
{
    Takeoff,
    Land,
    Flip,
    Bottom,
    Scrape,
    Stall
}

/// <summary>A/B/C 的含义随事件而定：Takeoff=离地速度，Land=冲击/滞空秒数/落地偏角，Flip=方向，Bottom=撞击速度</summary>
public readonly record struct PhysEvent(PhysEventKind Kind, double A = 0, double B = 0, double C = 0);

/// <summary>
/// 登山赛车的车辆物理：车身是一个刚体，前后轮各带一套「射线悬挂」。
/// 车轮只有被地面顶起来时才出弹簧力，车身不会被吸附到地形上——所以坡顶会自然腾空、
/// 搓板路被悬挂滤过一遍、落地冲击由行程吸收，这三件事都不需要额外打补丁。
/// </summary>
public sealed class HillClimbPhysics
{
    /// <summary>单轮弹簧刚度（加速度 / 单位压缩量）。两轮合计决定车身的起伏频率</summary>
    private const double SpringK = 260;

    /// <summary>单轮阻尼（加速度 / 单位压缩速度），约为临界阻尼的六成：留一点余振才像真车</summary>
    private const double SpringC = 18;

    /// <summary>悬挂行程：压过这个量就是硬碰，直接把车身顶回去。再长车轮就会画进车厢里</summary>
    private const double TravelMax = 12;

    /// <summary>俯仰转动惯量 = 质量 × 半轴距² × 该系数。大于 1 车身才不会被坡面拽着抖</summary>
    private const double InertiaScale = 2.4;

    /// <summary>单轮弹簧力上限：撞上石台阶时地面在几单位内抬高几十，不封顶会把整车弹飞</summary>
    private const double MaxSpringForce = 7000;

    /// <summary>保险杠比轮心再往外探出多少：车身歪到轮子够不着地时，先啃地的是它</summary>
    private const double BumperOverhang = 8;

    /// <summary>保险杠弹簧比轮子硬：它本来就是拿来扛一下的，扛完把车弹回轮子上</summary>
    private const double BumperK = 420;

    /// <summary>保险杠阻尼</summary>
    private const double BumperC = 26;

    /// <summary>保险杠装在车身中心下方多深（按车身离地高度的比例）</summary>
    private const double BumperDepth = 0.45;

    /// <summary>腾空时给油 / 刹车拧车身的角加速度，按车重折算</summary>
    private const double AirTorque = 12;

    /// <summary>腾空多久之后手动扭矩才给到满额（驱动轮拉到红线的时间）</summary>
    private const double SpinUpTime = 1.5;

    /// <summary>单轮着地时给油 / 刹车抬压车头的角加速度：轮子压着地，反作用力矩传不回车身多少</summary>
    private const double GroundSteerTorque = 1.2;

    /// <summary>腾空自转衰减</summary>
    private const double AirSpinDrag = 0.3;

    /// <summary>空中自转上限（rad/s）</summary>
    private const double MaxSpin = 10;

    /// <summary>行驶阻力</summary>
    private const double Drag = 0.5;

    /// <summary>低速扭矩加成：静止时驱动力的额外倍率。真车起步扭矩最大，停在陡坡上才爬得回去</summary>
    private const double LowSpeedTorque = 0.6;

    /// <summary>阻尼项用的压缩速度上限（单位/秒）</summary>
    private const double PenRateMax = 240;

    /// <summary>贴地时的俯仰阻尼：单轮着地（过坡顶、爬台阶）时弹簧给不出阻尼，靠它压住车头乱甩</summary>
    private const double GroundAngularDamping = 2.2;

    /// <summary>腾空时的俯仰阻尼：把起跳带的转速泄掉一部分，长跳才不至于一路翻到底</summary>
    private const double AngularDamping = 0.3;

    /// <summary>腾空时车身向飞行方向摆正的力度（rad/s² 每弧度）</summary>
    private const double AirAlign = 2.0;

    /// <summary>起跳瞬间角速度上限：悬挂回弹会放大坡顶的俯仰转速，不封顶就会带着整车后翻</summary>
    private const double TakeoffSpinMax = 2.4;

    /// <summary>离地满这么久才算真起跳，滤掉搓板路上的碎跳</summary>
    private const double TakeoffDelay = 0.10;

    /// <summary>腾空满这么久才算一次落地，碎跳不结算</summary>
    private const double LandDelay = 0.16;

    /// <summary>一次腾空里已完成几圈翻转（物理只计数，奖励由画面层发）</summary>
    public int FlipsAir;

    public readonly List<PhysEvent> Events = [];

    public HillClimbTerrain Terrain = null!;
    public Setup S = new();

    // ---- 输入 ----
    public bool Gas, Brake, Nitro;

    // ---- 车身状态 ----
    public double X, Y, Vx, Vy, Angle, AngVel;

    /// <summary>悬挂压缩量（>0 表示车轮被地面顶起）</summary>
    public double RearComp, FrontComp;
    public bool RearContact, FrontContact, OnGround = true;

    // ---- 腾空 ----
    public double AirTime, AirPeak, AirFloor, AirRoll;
    public double Impact;

    // ---- 派生量 ----
    public double Chord, Speed, Slip, WheelSpin, FreeSpin;
    public double Fuel, NitroLeft;
    public double HeadTilt, HeadTiltVel, NeckGrace;

    /// <summary>死因：flip / gap / neck；非空即本局结束</summary>
    public string? Dead;

    private double _prevChord;
    private double _scrapeClock;
    private bool _takeoffPending, _stalled;

    public sealed class Setup
    {
        public double Gravity;
        public double AirGravityScale = 0.62;
        public double Power, Vmax, Grip;
        public double WheelBase, WheelRadius, Ride;
        public double Mass = 1;
        public double NitroBoost = 1.35;
        public bool FourWheel;
        public double TractionBonus;
        public int SuspensionLevel;
        public double LandTolerance = 1.6;
        public double FuelCapacity = 100;
        public double FuelBurn = 1;
        public double NitroCapacity = 40;
        public double HeadX, HeadY;
        public double NeckLength = 10;
        public double HeadRadius = 7;
    }

    public void Reset()
    {
        X = 0;
        Y = Terrain.HeightAt(0) + S.Ride;
        Vx = Vy = Angle = AngVel = 0;
        RearComp = FrontComp = 0;
        RearContact = FrontContact = true;
        OnGround = true;
        AirTime = AirPeak = AirRoll = Impact = 0;
        AirFloor = Terrain.HeightAt(0);
        Chord = _prevChord = 0;
        Speed = Slip = WheelSpin = FreeSpin = 0;
        _scrapeClock = 0;
        Fuel = S.FuelCapacity;
        NitroLeft = S.NitroCapacity;
        HeadTilt = HeadTiltVel = NeckGrace = 0;
        Dead = null;
        FlipsAir = 0;
        Gas = Brake = Nitro = false;
        _takeoffPending = false;
        _stalled = false;
        Events.Clear();
    }

    public void Step(double dt)
    {
        if (Dead is not null) return;

        var half = S.WheelBase / 2;
        var drop = S.Ride - S.WheelRadius;
        var inertia = half * half * InertiaScale;

        // 悬挂上支点 = 车轮满伸展时的轮心；压缩量由地面高度与它的差决定
        var cos = Math.Cos(Angle);
        var sin = Math.Sin(Angle);
        var rx = X - half * cos + drop * sin;
        var ry = Y - half * sin - drop * cos;
        var fx = X + half * cos + drop * sin;
        var fy = Y + half * sin - drop * cos;

        var rg = Terrain.HeightAt(rx);
        var fg = Terrain.HeightAt(fx);
        var rPen = rg + S.WheelRadius - ry;
        var fPen = fg + S.WheelRadius - fy;
        var rOn = rPen > 0;
        var fOn = fPen > 0;
        var contacts = (rOn ? 1 : 0) + (fOn ? 1 : 0);
        var overGap = Terrain.InGap(rx) || Terrain.InGap(fx);
        // 两轮连线角：牵引方向与落地判定都按它算
        var chord = Math.Atan2(fg - rg, Math.Max(1, fx - rx));
        // 一只轮子悬在深沟上方时按上一刻的坡角算，否则沟底会给出离谱的坡度
        if (overGap) chord = _prevChord;
        _prevChord = chord;
        Chord = chord;

        // ---- 燃油与氮气 ----
        var running = Fuel > 0;
        Fuel -= (1.5 + (Gas ? 3.0 : 0) + (Brake ? 1.2 : 0) + (Nitro ? 4.0 : 0)) * S.FuelBurn * dt;
        if (Nitro && (NitroLeft <= 0 || !running)) Nitro = false;
        else if (Nitro) NitroLeft = Math.Max(0, NitroLeft - 12 * dt);
        if (Fuel <= 0 && !_stalled)
        {
            _stalled = true;
            Events.Add(new PhysEvent(PhysEventKind.Stall));
        }

        // ---- 受力 ----
        double ax = 0, tq = 0;
        var ay = 0.0;
        Impact = 0;

        if (rOn) WheelForce(rx - X, ry - Y, rPen, rx, ref ax, ref ay, ref tq);
        if (fOn) WheelForce(fx - X, fy - Y, fPen, fx, ref ax, ref ay, ref tq);

        // 保险杠：姿态歪到轮子够不着地时先啃的是它，啃一下把车弹回轮子上
        var bumpers = 0;
        if (BumperForce(-half - BumperOverhang, -S.Ride * BumperDepth, ref ax, ref ay, ref tq)) bumpers++;
        if (BumperForce(half + BumperOverhang, -S.Ride * BumperDepth, ref ax, ref ay, ref tq)) bumpers++;

        var airborne = contacts == 0 && bumpers == 0;
        ay -= S.Gravity * (airborne ? S.AirGravityScale : 1);

        if (contacts > 0 && running)
        {
            // 两轮同时着地才给满牵引；两驱时单轮着地打八五折，四驱配件补回来
            var drive = S.FourWheel ? 1 + S.TractionBonus : contacts == 2 ? 1.0 : 0.85;
            // 低速扭矩更足：真车起步扭矩最大，这样停在陡坡上还能重新爬上去
            var lowSpeed = 1 + LowSpeedTorque * Math.Clamp(1 - Math.Sqrt(Vx * Vx + Vy * Vy) / Math.Max(1, S.Vmax), 0, 1);
            var force = S.Power * (Nitro ? S.NitroBoost : 1) * drive * S.Grip * lowSpeed;
            var dir = (Gas ? 1.0 : 0) - (Brake ? 0.75 : 0);
            // 驱动力沿各驱动轮接触点的地面切线给，不沿两轮连线角：
            // 台阶这类地形两轮下方的坡度并不等于连线坡度，按连线给会被法向力顶回来而爬不上去
            if (dir != 0)
            {
                if (rOn) Drive(rx, force * dir * (fOn ? 0.5 : 1.0), ref ax, ref ay);
                if (fOn) Drive(fx, force * dir * (rOn ? 0.5 : 1.0), ref ax, ref ay);
            }

            ax -= Vx * Drag * S.Grip;
            ay -= Vy * Drag * S.Grip;
        }

        Vx += ax * dt;
        Vy += ay * dt;

        if (airborne)
        {
            // 腾空：车轮转起来的反作用力矩拧车身——给油抬头、刹车压头，与真车一致
            var steer = (Gas ? 1 : 0) - (Brake ? 1 : 0);
            // 驱动轮在腾空里从落地转速往红线上爬，反作用力矩跟着一起爬：
            // 零点几秒的小跳车轮还没转起来，拧不动车身；腾空够久才翻得动
            var spinUp = Math.Clamp(AirTime * AirTime / (SpinUpTime * SpinUpTime), 0.12, 1.0);
            var torque = steer * AirTorque / Math.Max(0.4, S.Mass) * spinUp;
            AngVel += torque * dt;

            // 玩家不碰油门刹车时，车身顺着飞行方向慢慢摆正；一旦给了输入，姿态就全交给玩家
            var speed = Math.Sqrt(Vx * Vx + Vy * Vy);
            if (steer == 0 && speed > 60)
            {
                var err = Normalize(Math.Atan2(Vy, Vx) - Angle);
                if (Math.Abs(err) < 1.2) AngVel += Math.Clamp(err, -0.6, 0.6) * AirAlign * dt;
            }

            AngVel = Math.Clamp(AngVel, -MaxSpin, MaxSpin) * (1 - Math.Min(0.5, (AirSpinDrag + AngularDamping) * dt));
        }
        else
        {
            AngVel += tq / inertia * dt;
            AngVel *= 1 - Math.Min(0.5, GroundAngularDamping * dt);
            // 单轮着地时还给一点手动扭矩：石台阶上给油能抬车头
            if (contacts == 1 && bumpers == 0)
            {
                var steer = (Gas ? 1 : 0) - (Brake ? 1 : 0);
                var torque = steer * GroundSteerTorque / Math.Max(0.4, S.Mass);
                // 车头已经比地面连线高出很多时，再给油就是把它掀过去，不是抬它
                if (torque * Normalize(Angle - chord) > 0) torque = 0;
                AngVel += torque * dt;
            }
        }

        X += Vx * dt;
        Y += Vy * dt;
        Angle += AngVel * dt;

        // 起点线就是后边界：停在线上时刹车只会顶住车身，不能再往后退
        if (X < 0)
        {
            X = 0;
            if (Vx < 0) Vx = 0;
        }

        // 限速只在贴地时约束，腾空保留起跳动能
        var vmax = S.Vmax * (Nitro ? 1.2 : 1);
        var sp = Math.Sqrt(Vx * Vx + Vy * Vy);
        var cap = contacts > 0 ? vmax : vmax * 1.45;
        if (sp > cap)
        {
            var k = cap / sp;
            Vx *= k;
            Vy *= k;
            sp = cap;
        }

        Speed = sp;
        RearComp = Math.Clamp(rPen, 0, TravelMax);
        FrontComp = Math.Clamp(fPen, 0, TravelMax);
        RearContact = rOn;
        FrontContact = fOn;

        ResolveBottom(half, drop);

        // 掉进深沟：车身已经压到近侧沟沿以下。台唇后那一小段平台仍算地面，不能按「碰到沟范围」判死
        if (Terrain.InGap(X))
        {
            foreach (var gap in Terrain.Gaps)
            {
                if (X > gap.X0 && X < gap.X1 && Y < Terrain.HeightAt(gap.X0 - 12) - 14)
                {
                    Die("gap");
                    return;
                }
            }
        }

        UpdateAirState(contacts + bumpers, rg, fg, chord, dt);
        if (Dead is not null) return;

        // ---- 司机头部：颈部弹簧跟着角速度与油门刹车前后摆，摆到哪就按哪判定触地 ----
        var target = Math.Clamp(AngVel * 0.3 - (Gas ? 0.14 : 0) + (Brake ? 0.14 : 0), -0.7, 0.7);
        HeadTiltVel += ((target - HeadTilt) * 90 - HeadTiltVel * 11) * dt;
        HeadTilt = Math.Clamp(HeadTilt + HeadTiltVel * dt, -0.85, 0.85);
        NeckGrace = Math.Max(0, NeckGrace - dt);
        var head = HeadWorld();
        if (head.Y - S.HeadRadius + (NeckGrace > 0 ? 15 : 0) <= Terrain.HeightAt(head.X)) { Die("neck"); return; }

        // 车身中心已经压进地面：翻车
        if (Y < Terrain.HeightAt(X) + 3) { Die("flip"); return; }

        // 抓地不足时驱动轮空转：冰面一边冒烟一边看着速度往上蹿
        var wantSlip = contacts > 0 && running && Gas ? Math.Clamp((0.95 - S.Grip) * 1.8, 0, 1.5) : 0;
        Slip += (wantSlip - Slip) * Math.Min(1, dt * 3.2);

        if (contacts > 0 && Math.Abs(Normalize(Angle - chord)) > 0.5 && Math.Abs(Vx) > 120)
        {
            // 底盘刮地：掉速并抛事件，火星与闷响由画面层放
            Vx *= 1 - Math.Min(0.4, 0.6 * dt);
            _scrapeClock -= dt;
            if (_scrapeClock <= 0)
            {
                _scrapeClock = 0.1;
                Events.Add(new PhysEvent(PhysEventKind.Scrape));
            }
        }
        else
        {
            _scrapeClock = 0;
        }

        // 驱动轮：贴地按纯滚动，打滑多转一截；腾空时松油慢转、给油就飙到红区
        if (contacts > 0)
        {
            FreeSpin = 0;
            WheelSpin += Vx * dt * (1 + Slip * 1.1) / Math.Max(1, S.WheelRadius);
        }
        else
        {
            var free = running && Gas ? S.Vmax * 1.3 : Math.Abs(Vx) * 0.5;
            FreeSpin += (free - FreeSpin) * Math.Min(1, dt * 2.8);
            WheelSpin += FreeSpin * dt / Math.Max(1, S.WheelRadius);
        }
    }

    /// <summary>沿轮下地面切线施加驱动 / 制动</summary>
    private void Drive(double wx, double force, ref double ax, ref double ay)
    {
        var slope = (Terrain.HeightAt(wx + 2) - Terrain.HeightAt(wx - 2)) / 4;
        var inv = 1 / Math.Sqrt(1 + slope * slope);
        ax += force * inv;
        ay += force * slope * inv;
    }

    /// <summary>车轮的弹簧力沿地面法线推车身，同时在力臂上产生俯仰力矩</summary>
    private void WheelForce(double lx, double ly, double pen, double wx, ref double ax, ref double ay, ref double tq)
    {
        var slope = (Terrain.HeightAt(wx + 2) - Terrain.HeightAt(wx - 2)) / 4;
        var inv = 1 / Math.Sqrt(1 + slope * slope);
        var nx = -slope * inv;
        var ny = inv;

        // 轮心速度 = 车身速度 + 角速度叉乘力臂；压向地面的速度就是弹簧的压缩速度
        var vwx = Vx - AngVel * ly;
        var vwy = Vy + AngVel * lx;
        // 压缩速度封顶：撞上石台阶时地面在几单位内抬高几十，阻尼项按原始值算会直接把车掀翻
        var penRate = Math.Clamp(-(vwx * nx + vwy * ny), -PenRateMax, PenRateMax);
        if (penRate > Impact) Impact = penRate;

        var k = SpringK * (1 + 0.04 * S.SuspensionLevel);
        var c = SpringC * (1 + 0.08 * S.SuspensionLevel);
        var f = Math.Clamp(k * pen + c * penRate, 0, MaxSpringForce);

        ax += nx * f;
        ay += ny * f;
        tq += lx * (ny * f) - ly * (nx * f);
    }

    /// <summary>保险杠触地：车身姿态歪到轮子够不着地时先啃的是它，力臂在车身外侧，把车扳回轮子上</summary>
    private bool BumperForce(double sx, double sy, ref double ax, ref double ay, ref double tq)
    {
        var cos = Math.Cos(Angle);
        var sin = Math.Sin(Angle);
        var lx = sx * cos - sy * sin;
        var ly = sx * sin + sy * cos;
        var wx = X + lx;
        var pen = Terrain.HeightAt(wx) - (Y + ly);
        if (pen <= 0) return false;

        var slope = (Terrain.HeightAt(wx + 2) - Terrain.HeightAt(wx - 2)) / 4;
        var inv = 1 / Math.Sqrt(1 + slope * slope);
        var nx = -slope * inv;
        var ny = inv;

        var vwx = Vx - AngVel * ly;
        var vwy = Vy + AngVel * lx;
        var penRate = Math.Clamp(-(vwx * nx + vwy * ny), -PenRateMax, PenRateMax);
        var f = Math.Clamp(BumperK * pen + BumperC * penRate, 0, MaxSpringForce);

        ax += nx * f;
        ay += ny * f;
        tq += lx * (ny * f) - ly * (nx * f);
        return true;
    }

    /// <summary>悬挂压到底：把车身沿法线顶回去并吃掉撞向地面的速度，防止高速穿地</summary>
    private void ResolveBottom(double half, double drop)
    {
        for (var i = 0; i < 2; i++)
        {
            var sx = i == 0 ? -half : half;
            var cos = Math.Cos(Angle);
            var sin = Math.Sin(Angle);
            var wx = X + sx * cos + drop * sin;
            var wy = Y + sx * sin - drop * cos;
            var pen = Terrain.HeightAt(wx) + S.WheelRadius - wy;
            if (pen <= TravelMax) continue;

            var slope = (Terrain.HeightAt(wx + 2) - Terrain.HeightAt(wx - 2)) / 4;
            var inv = 1 / Math.Sqrt(1 + slope * slope);
            var nx = -slope * inv;
            var ny = inv;
            var push = pen - TravelMax;
            X += nx * push;
            Y += ny * push;
            var vn = Vx * nx + Vy * ny;
            if (vn < 0)
            {
                Vx -= vn * nx;
                Vy -= vn * ny;
                Events.Add(new PhysEvent(PhysEventKind.Bottom, -vn));
            }
        }
    }

    private void UpdateAirState(int contacts, double rg, double fg, double chord, double dt)
    {
        if (contacts == 0)
        {
            if (OnGround)
            {
                OnGround = false;
                AirFloor = (rg + fg) / 2;
                AirTime = 0;
                AirPeak = 0;
                AirRoll = 0;
                FlipsAir = 0;
                _takeoffPending = true;
                AngVel = Math.Clamp(AngVel, -TakeoffSpinMax, TakeoffSpinMax);
            }

            AirTime += dt;
            AirPeak = Math.Max(AirPeak, Y - AirFloor);
            AirRoll += AngVel * dt;

            if (_takeoffPending && AirTime > TakeoffDelay)
            {
                _takeoffPending = false;
                Events.Add(new PhysEvent(PhysEventKind.Takeoff, Math.Abs(Vx)));
            }

            while (Math.Abs(AirRoll) >= Math.PI * 2)
            {
                var dir = Math.Sign(AirRoll);
                AirRoll -= dir * Math.PI * 2;
                FlipsAir++;
                Events.Add(new PhysEvent(PhysEventKind.Flip, dir));
            }

            return;
        }

        if (OnGround)
        {
            // 四轮朝天还硬撑在地面上：直接判翻车
            if (Math.Abs(Normalize(Angle)) > 1.9) Die("flip");
            return;
        }

        // 刚落地
        OnGround = true;
        if (AirTime < LandDelay)
        {
            // 碎跳：不结算，直接当作一直在地上
            AirTime = 0;
            AirRoll = 0;
            FlipsAir = 0;
            return;
        }

        var off = Math.Abs(Normalize(Angle - chord));
        if (off > S.LandTolerance) { Die("flip"); return; }

        // 落地瞬间吃掉一部分角速度并给头部一点缓冲，否则机头刚啃到坡面就判负
        AngVel *= 0.55;
        NeckGrace = 0.2;
        Events.Add(new PhysEvent(PhysEventKind.Land, Impact, AirTime, off));
        AirTime = 0;

        if (Math.Abs(Normalize(Angle)) > 1.9) Die("flip");
    }

    private void Die(string reason) => Dead = reason;

    public (double X, double Y) HeadWorld()
    {
        var hx = S.HeadX + Math.Sin(HeadTilt) * S.NeckLength;
        var hy = S.HeadY + S.NeckLength - Math.Cos(HeadTilt) * S.NeckLength;
        var cos = Math.Cos(Angle);
        var sin = Math.Sin(Angle);
        return (X + hx * cos + hy * sin, Y + hx * sin - hy * cos);
    }

    public static double Normalize(double a)
    {
        while (a > Math.PI) a -= 2 * Math.PI;
        while (a < -Math.PI) a += 2 * Math.PI;
        return a;
    }
}
