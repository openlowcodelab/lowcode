using H.Education.Application.Contracts;

namespace H.Education.Application;

internal static class EssaySampleCatalog
{
    public static IReadOnlyList<EssaySampleDto> All { get; } =
    [
        new()
        {
            Id = "chinese-trip",
            Subject = EducationSubjectEnum.Chinese,
            Stage = SchoolStageEnum.Primary,
            Title = "一次难忘的旅行",
            Theme = "旅行与成长",
            Genre = "记叙文",
            Content = """
                    去年暑假，我和父母一起去了海边。那是我第一次看见大海，也是我至今最难忘的一次旅行。

                    清晨，我们沿着沙滩慢慢走。太阳刚刚升起，海面上洒满金色的光。一阵风吹来，凉丝丝的，还带着一点咸咸的味道。我脱下鞋，踩着柔软的沙子奔向海边。海浪一层接着一层涌上来，又在脚下退去，像在和我捉迷藏。

                    下午，爸爸教我游泳。刚开始，我紧紧抓住游泳圈不敢松手。爸爸鼓励我：“别怕，先试着让身体浮起来。”我深吸一口气，慢慢松开手，没想到身体真的浮了起来。虽然我呛了几口水，但当我第一次独立游出几米远时，心里比吃了蜜还甜。

                    回家的路上，我望着窗外渐渐远去的大海，忽然明白，旅行不只是看到美丽的风景，更是学会勇敢、坚持和合作。这次旅行像一颗闪亮的星星，留在了我的记忆里。
                    """,
            Highlights = ["按时间顺序描写旅行经过", "调动视觉、听觉和触觉", "结尾写出真实感悟"]
        },
        new()
        {
            Id = "chinese-spring",
            Subject = EducationSubjectEnum.Chinese,
            Stage = SchoolStageEnum.Primary,
            Title = "春天来了",
            Theme = "季节与自然",
            Genre = "写景文",
            Content = """
                    春天来了，她悄悄走进了我们的校园。

                    教学楼前，迎春花最先吹起金色的小喇叭。它们你挨着我，我挨着你，在枝头热闹地说着悄悄话。花坛里，小草从泥土里探出嫩绿的脑袋，东张西望，好像对周围的一切都感到新奇。操场边的柳树也抽出了新芽，长长的柳枝垂下来，在微风中轻轻摆动。

                    下课铃一响，同学们像快乐的小鸟飞向操场。大家脱下厚厚的外套，在阳光下奔跑、跳绳、放风筝。一只燕子从头顶掠过，剪刀似的尾巴划过蓝天。我闭上眼睛，闻到了青草和花香混合在一起的味道。

                    我爱春天，爱她的温暖，爱她的色彩，更爱她带给校园的无限生机。
                    """,
            Highlights = ["抓住校园里的典型春景", "运用拟人和比喻", "从景物写到人物活动"]
        },
        new()
        {
            Id = "chinese-moved",
            Subject = EducationSubjectEnum.Chinese,
            Stage = SchoolStageEnum.JuniorHigh,
            Title = "那一次，我真感动",
            Theme = "亲情与关爱",
            Genre = "记叙文",
            Content = """
                    深秋的雨下了一整天，我拖着发烫的身体走出教室，心里既难受又委屈。父母都出差了，奶奶又不在身边，我只好独自冒雨回家。

                    雨点打在伞面上，发出急促的响声。街上的行人很少，路灯在雨雾中晕成一团团昏黄的光。我缩着脖子，快步往前走，只想赶快钻进被窝。

                    经过小区门口时，一个熟悉的身影让我停住了脚步。是邻居张阿姨。她撑着一把伞，怀里还抱着另一把。“我就知道你没带伞。”她快步走过来，把伞递给我，又摸了摸我的额头，“脸色这么难看，先到我家吃点热饭吧。”

                    那一刻，我的眼眶一下子热了。张阿姨和我非亲非故，却一直留心着我。热腾腾的姜汤驱走了身上的寒意，也让我明白，温暖常常藏在那些看似平常的关心里。

                    雨还在下，我的心里却亮堂堂的。那一次，我真感动。
                    """,
            Highlights = ["用环境描写衬托心情", "通过动作与语言刻画人物", "首尾呼应，点明感动原因"]
        },
        new()
        {
            Id = "chinese-setback",
            Subject = EducationSubjectEnum.Chinese,
            Stage = SchoolStageEnum.SeniorHigh,
            Title = "在挫折中成长",
            Theme = "挫折与奋斗",
            Genre = "议论文",
            Content = """
                    溪流遇到岩石，会激起更美的浪花；树木经历风雨，会长出更坚实的年轮。挫折并不是成长的终点，而是生命走向成熟必须经过的一站。

                    挫折能暴露不足，为进步指明方向。一次考试的失利，让我们看清知识体系中的漏洞；一次比赛的失败，使我们发现训练方法与心理素质上的短板。如果只看见失败带来的沮丧，而不追问失败的原因，那么同样的错误便可能反复出现。真正有价值的态度，是把挫折当作一面镜子，照见不足，也照见可能。

                    然而，面对挫折不能止于反思，更要付诸行动。制定切实可行的计划，保持稳定而持久的努力，并根据结果不断调整，才能把反思转化为成长。与此同时，我们也应学会寻求帮助，在师长、同伴的支持中积蓄重新出发的力量。

                    当然，正视挫折并不意味着美化苦难。我们可以痛苦，可以暂停，但不应因此否定自己。成长不是永远不跌倒，而是跌倒之后仍愿意站起来，带着经验继续向前。

                    愿我们都能在挫折中保持清醒与勇气，让每一次跌倒都成为向上攀登的台阶。
                    """,
            Highlights = ["中心论点明确", "事例与分析相结合", "辩证看待挫折，避免空泛说教"]
        },
        new()
        {
            Id = "english-trip",
            Subject = EducationSubjectEnum.English,
            Stage = SchoolStageEnum.Primary,
            Title = "A Memorable Trip",
            Theme = "旅行与成长",
            Genre = "Narrative",
            Content = """
                    Last summer, my family went to the seaside. It was my first time to see the sea, and I was very excited.

                    In the morning, we walked along the beach. The sun was shining, and the sea was blue. I took off my shoes and ran towards the water. The waves came and went, as if they were playing with me.

                    In the afternoon, my father taught me to swim. At first, I was afraid to let go of the swimming ring. My father encouraged me to try. After a few tries, I could swim several meters by myself. I felt proud and happy.

                    On our way home, I looked out of the window and thought about the day. The beautiful scenery was wonderful, but learning to be brave was even better. It was truly a memorable trip.
                    """,
            Highlights = ["Uses clear time markers", "Describes feelings and actions", "Ends with a personal reflection"]
        },
        new()
        {
            Id = "english-season",
            Subject = EducationSubjectEnum.English,
            Stage = SchoolStageEnum.JuniorHigh,
            Title = "My Favorite Season",
            Theme = "季节与自然",
            Genre = "Descriptive",
            Content = """
                    Of the four seasons, autumn is my favorite. The weather is cool and comfortable, and the sky often seems higher and bluer than in summer.

                    The leaves on the trees gradually turn yellow, orange and red. When the wind blows, colorful leaves dance in the air and fall softly to the ground. Walking along the tree-lined path after school is one of my greatest pleasures.

                    Autumn is also a season of harvest. Farmers bring in crops, and the market is filled with fresh fruit. Everything seems to remind us that hard work can bring sweet results.

                    I love autumn not only for its beautiful colors, but also for its peaceful and hopeful atmosphere. It teaches me to appreciate what we have and to prepare for the future.
                    """,
            Highlights = ["Develops one central idea", "Uses sensory details", "Moves from description to reflection"]
        },
        new()
        {
            Id = "english-admire",
            Subject = EducationSubjectEnum.English,
            Stage = SchoolStageEnum.JuniorHigh,
            Title = "The Person I Admire Most",
            Theme = "人物与榜样",
            Genre = "Character sketch",
            Content = """
                    The person I admire most is my English teacher, Miss Li. She is not famous, but she has a special way of making every student feel important.

                    In class, Miss Li explains difficult grammar through interesting stories. She never laughs at us when we make mistakes. Instead, she says, “Mistakes are proof that you are trying.” Her patience has helped many shy students become confident speakers.

                    What I admire most is her kindness. Last term, I was worried about an important speech competition. She stayed after school and practised with me every day. Even when I forgot my lines, she smiled and encouraged me to try again. With her help, I finally finished the speech successfully.

                    Miss Li has taught me more than English. She has shown me that a good teacher can inspire students with patience, trust and genuine care.
                    """,
            Highlights = ["Introduces the person clearly", "Supports ideas with a specific example", "Uses direct speech naturally"]
        },
        new()
        {
            Id = "english-reading",
            Subject = EducationSubjectEnum.English,
            Stage = SchoolStageEnum.SeniorHigh,
            Title = "The Importance of Reading",
            Theme = "阅读与成长",
            Genre = "Argumentative",
            Content = """
                    In an age of short videos and constant notifications, reading may seem less attractive than it once was. However, its importance has not decreased. Reading remains one of the most valuable ways to broaden our minds and deepen our understanding of the world.

                    First, reading allows us to learn from experiences beyond our own. A history book takes us to distant times, while a novel lets us see life through another person's eyes. These experiences encourage empathy and help us question our assumptions.

                    Second, reading trains us to think carefully. Unlike information that is presented in a few seconds, a book develops ideas step by step. Following an argument requires attention, imagination and reflection—abilities that are useful in both study and daily life.

                    Of course, reading should not become a competition about the number of books finished. What matters is finding works that interest us and thinking about what they mean. Even twenty minutes of focused reading each day can make a difference over time.

                    Reading is not an escape from reality, but a way to understand reality more fully. By making it a habit, we invest in a richer and more thoughtful life.
                    """,
            Highlights = ["States a clear position", "Develops supporting points logically", "Acknowledges a counterpoint and responds"]
        }
    ];
}
