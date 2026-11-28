namespace H.Education.Application.Contracts;

/// <summary>
/// 枚举展示文案
/// </summary>
public static class EducationEnumExtensions
{
    public static string GetSubjectName(this EducationSubjectEnum subject) => subject switch
    {
        EducationSubjectEnum.Chinese => "语文",
        EducationSubjectEnum.Math => "数学",
        EducationSubjectEnum.English => "英语",
        _ => "未知"
    };

    public static string GetQuestionTypeName(this QuestionTypeEnum type) => type switch
    {
        QuestionTypeEnum.SingleChoice => "单选题",
        QuestionTypeEnum.MultipleChoice => "多选题",
        QuestionTypeEnum.TrueFalse => "判断题",
        QuestionTypeEnum.FillBlank => "填空题",
        QuestionTypeEnum.ShortAnswer => "简答题",
        QuestionTypeEnum.Calculation => "计算题",
        QuestionTypeEnum.Composition => "作文",
        _ => "未知题型"
    };

    /// <summary>是否为可机器精确判定的客观题</summary>
    public static bool IsObjective(this QuestionTypeEnum type) => type switch
    {
        QuestionTypeEnum.SingleChoice or QuestionTypeEnum.TrueFalse
            or QuestionTypeEnum.FillBlank or QuestionTypeEnum.Calculation => true,
        QuestionTypeEnum.MultipleChoice => true,
        _ => false
    };

    public static string GetStatusName(this PaperStatusEnum status) =>
        status == PaperStatusEnum.Published ? "已发布" : "草稿";

    public static string GetKindName(this PaperKindEnum kind) =>
        kind == PaperKindEnum.UnitTest ? "单元测试卷" : "普通练习卷";

    public static string GetGenerateStateName(this PaperGenerateStateEnum state) => state switch
    {
        PaperGenerateStateEnum.Generating => "生成中",
        PaperGenerateStateEnum.Failed => "生成失败",
        _ => "已完成"
    };

    public static string GetStatusName(this AnswerSheetStatusEnum status) => status switch
    {
        AnswerSheetStatusEnum.Answering => "答题中",
        AnswerSheetStatusEnum.Saved => "已保存",
        AnswerSheetStatusEnum.Graded => "已批改",
        _ => "未知"
    };

    public static string GetGameName(this PracticeGameTypeEnum game) => game switch
    {
        PracticeGameTypeEnum.EnglishWord => "单词闯关",
        PracticeGameTypeEnum.ChinesePoem => "诗词填空",
        PracticeGameTypeEnum.EnglishListening => "听力练习",
        PracticeGameTypeEnum.EnglishDialogue => "对话练习",
        PracticeGameTypeEnum.FeihuaLing => "飞花令",
        PracticeGameTypeEnum.ChineseWriting => "语文写作练习",
        PracticeGameTypeEnum.EnglishWriting => "英语写作练习",
        _ => "练习"
    };

    public static string GetGenderName(this GenderEnum gender) => gender switch
    {
        GenderEnum.Male => "男",
        GenderEnum.Female => "女",
        _ => "未填写"
    };

    public static string GetStageName(this SchoolStageEnum stage) => stage switch
    {
        SchoolStageEnum.Primary => "小学",
        SchoolStageEnum.JuniorHigh => "初中",
        SchoolStageEnum.SeniorHigh => "高中",
        _ => "未知学段"
    };

}
