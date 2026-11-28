using H.Education.Application.Contracts;
using Volo.Abp;

namespace H.Education.Application.Practice;

public abstract class WritingPracticeGenerator : IPracticeItemGenerator
{
    public abstract PracticeGameTypeEnum GameType { get; }
    public abstract EducationSubjectEnum Subject { get; }

    public List<GeneratedPracticeItem> Generate(PracticeGenerateRequest request)
    {
        var theme = request.Keyword?.Trim();
        if (string.IsNullOrWhiteSpace(theme))
        {
            throw new UserFriendlyException("请先输入写作主题");
        }

        var gradeNumber = EducationGrades.Parse(request.Grade);
        var minimum = Subject == EducationSubjectEnum.Chinese
            ? gradeNumber <= 3 ? 100 : gradeNumber <= 6 ? 200 : gradeNumber <= 9 ? 350 : 600
            : gradeNumber <= 3 ? 40 : gradeNumber <= 6 ? 60 : gradeNumber <= 9 ? 80 : 120;

        return
        [
            new GeneratedPracticeItem(
                PracticeInputTypeEnum.Composition,
                BuildPrompt(theme, request.Grade, minimum),
                [],
                BuildRubric(),
                BuildHint(minimum))
        ];
    }

    private string BuildPrompt(string theme, string grade, int minimum) => Subject switch
    {
        EducationSubjectEnum.Chinese =>
            $"写作主题：{theme}\n请以「{theme}」为题，写一篇符合{grade}水平的作文。要求中心明确、内容具体、条理清楚、语句通顺，不少于 {minimum} 字。",
        _ =>
            $"Writing topic: {theme}\nWrite an English composition for {EnglishGrade(grade)} on the topic “{theme}”. Write at least {minimum} words. Use clear paragraphs and complete sentences."
    };

    private string BuildRubric() => Subject == EducationSubjectEnum.Chinese
        ? "中心立意（30分）；内容具体（30分）；结构条理（20分）；语言表达（20分）。"
        : "Task completion（30 points）；Content and ideas（30 points）；Organization（20 points）；Language（20 points）.";

    private string BuildHint(int minimum) => Subject == EducationSubjectEnum.Chinese
        ? $"建议不少于 {minimum} 字，先列提纲再写作。"
        : $"Write at least {minimum} words. Use clear paragraphs.";

    private static string EnglishGrade(string grade) => EducationGrades.Parse(grade) switch
    {
        <= 6 => "primary school",
        <= 9 => "junior high school",
        _ => "senior high school"
    };
}

public class ChineseWritingGenerator : WritingPracticeGenerator
{
    public override PracticeGameTypeEnum GameType => PracticeGameTypeEnum.ChineseWriting;
    public override EducationSubjectEnum Subject => EducationSubjectEnum.Chinese;
}

public class EnglishWritingGenerator : WritingPracticeGenerator
{
    public override PracticeGameTypeEnum GameType => PracticeGameTypeEnum.EnglishWriting;
    public override EducationSubjectEnum Subject => EducationSubjectEnum.English;
}
