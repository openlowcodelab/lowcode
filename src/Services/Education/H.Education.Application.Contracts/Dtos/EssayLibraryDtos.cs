namespace H.Education.Application.Contracts;

public class EssaySampleDto
{
    public string Id { get; set; } = string.Empty;
    public EducationSubjectEnum Subject { get; set; }
    public SchoolStageEnum Stage { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Theme { get; set; } = string.Empty;
    public string Genre { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public List<string> Highlights { get; set; } = [];
}

public class EssayLibraryQueryDto
{
    public EducationSubjectEnum Subject { get; set; }
    public SchoolStageEnum? Stage { get; set; }
    public string? Keyword { get; set; }
}
