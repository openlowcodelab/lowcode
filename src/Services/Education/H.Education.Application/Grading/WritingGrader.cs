using System.Text.Json;
using System.Text.RegularExpressions;
using H.AI.Application.Contracts;
using H.Education.Application.Contracts;

namespace H.Education.Application.Grading;

public record WritingGrade(int Score, string Feedback);

public class WritingGrader
{
    private readonly IAiCompletionAppService _aiCompletionAppService;

    public WritingGrader(IAiCompletionAppService aiCompletionAppService)
    {
        _aiCompletionAppService = aiCompletionAppService;
    }

    public async Task<WritingGrade> GradeAsync(
        EducationSubjectEnum subject,
        string grade,
        string prompt,
        string rubric,
        string? studentAnswer)
    {
        var answer = studentAnswer?.Trim() ?? string.Empty;
        if (answer.Length == 0)
        {
            return new WritingGrade(0, "未作答");
        }

        try
        {
            var response = await _aiCompletionAppService.CompleteAsync(new AiCompletionInputDto
            {
                SystemPrompt = "你是一名熟悉中小学语文与英语写作评价标准的老师。只输出一个 JSON 对象，不要输出其它文字。",
                UserMessage = BuildPrompt(subject, grade, prompt, rubric, answer),
                Temperature = 0.1f,
                MaxTokens = 3000
            });

            var gradeResult = ParseAiGrade(response.Data?.Content);
            if (gradeResult is not null) return gradeResult;
        }
        catch (Exception)
        {
        }

        return GradeByLength(subject, grade, answer);
    }

    private static string BuildPrompt(
        EducationSubjectEnum subject,
        string grade,
        string prompt,
        string rubric,
        string answer)
    {
        var language = subject == EducationSubjectEnum.Chinese ? "中文作文" : "英文书面表达";
        return $"请批改一篇{grade}的{language}，满分 100 分。\n" +
               $"写作题目与要求：\n{prompt}\n\n" +
               $"评分要点：\n{rubric}\n\n" +
               $"学生作答：\n{answer}\n\n" +
               "请严格按照下面的 JSON 结构输出：\n" +
               "{ \"score\": 0, \"comment\": \"两三句话点评，先肯定亮点，再指出最需要改进的一点并给出可执行建议\" }\n" +
               "score 必须是 0 到 100 之间的数字。评价要符合该年级水平，不能因表述与常见范文不同而扣分。";
    }

    private static WritingGrade? ParseAiGrade(string? content)
    {
        if (string.IsNullOrWhiteSpace(content)) return null;

        var start = content.IndexOf('{');
        var end = content.LastIndexOf('}');
        if (start < 0 || end <= start) return null;

        try
        {
            using var document = JsonDocument.Parse(content[start..(end + 1)]);
            var root = document.RootElement;
            if (!root.TryGetProperty("score", out var scoreElement)) return null;

            decimal? score = scoreElement.ValueKind switch
            {
                JsonValueKind.Number => scoreElement.TryGetDecimal(out var value) ? value : null,
                JsonValueKind.String => decimal.TryParse(scoreElement.GetString(), out var value) ? value : null,
                _ => null
            };
            if (score is null) return null;

            var comment = root.TryGetProperty("comment", out var commentElement)
                ? commentElement.GetString()?.Trim()
                : null;

            return new WritingGrade(
                (int)Math.Round(Math.Clamp(score.Value, 0, 100), MidpointRounding.AwayFromZero),
                string.IsNullOrWhiteSpace(comment) ? "已完成写作评分。" : comment);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static WritingGrade GradeByLength(EducationSubjectEnum subject, string grade, string answer)
    {
        var gradeNumber = EducationGrades.Parse(grade);
        var minimum = subject == EducationSubjectEnum.Chinese
            ? gradeNumber <= 3 ? 100 : gradeNumber <= 6 ? 200 : gradeNumber <= 9 ? 350 : 600
            : gradeNumber <= 3 ? 40 : gradeNumber <= 6 ? 60 : gradeNumber <= 9 ? 80 : 120;
        var units = subject == EducationSubjectEnum.Chinese
            ? answer.Count(char.IsLetterOrDigit)
            : Regex.Matches(answer, @"\b[\w'-]+\b").Count;
        var paragraphs = answer.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Length;
        var lengthRatio = Math.Min(1.0, units / (double)minimum);
        var paragraphRatio = Math.Min(1.0, paragraphs / 3.0);
        var score = (int)Math.Round(100 * (0.7 * lengthRatio + 0.3 * paragraphRatio));

        var unitLabel = subject == EducationSubjectEnum.Chinese ? "字" : "词";
        return new WritingGrade(score,
            $"AI 批改暂不可用，本得分仅按篇幅与段落完整度估算（{units} {unitLabel}，{paragraphs} 段），不代表内容质量。请稍后重试 AI 点评。");
    }
}
