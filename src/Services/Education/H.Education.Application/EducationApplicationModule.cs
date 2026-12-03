using H.Education.Application.Exam;
using H.Education.Application.Grading;
using H.Education.Application.Practice;
using H.Education.Application.Speech;
using H.Education.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Volo.Abp.Modularity;

namespace H.Education.Application;

[DependsOn(
    typeof(EducationEntityFrameworkCoreModule)
)]
public class EducationApplicationModule : AbpModule
{
    public override void ConfigureServices(ServiceConfigurationContext context)
    {
        // 命题与批改
        context.Services.AddScoped<AiPaperGenerator>();
        context.Services.AddScoped<AnswerGrader>();
        context.Services.AddScoped<WritingGrader>();
        // AI 命题的 Hangfire 后台任务（宿主里 BackgroundTask 应用已配好 Hangfire 与服务器）
        context.Services.AddTransient<PaperGenerationJob>();

        // 听力与对话的朗读：Edge 在线朗读合成 mp3，没配 Education:Speech 时用代码里的默认音色
        context.Services.Configure<SpeechOptions>(
            context.Services.GetConfiguration().GetSection(SpeechOptions.SectionName));
        context.Services.AddTransient<SpeechService>();

        // 趣味练习出题器：新增游戏只需实现 IPracticeItemGenerator 并在此注册
        context.Services.AddTransient<IPracticeItemGenerator, EnglishWordGenerator>();
        context.Services.AddTransient<IPracticeItemGenerator, ChinesePoemGenerator>();
        context.Services.AddTransient<IPracticeItemGenerator, FeihuaLingGenerator>();
        context.Services.AddTransient<IPracticeItemGenerator, EnglishListeningGenerator>();
        context.Services.AddTransient<IPracticeItemGenerator, EnglishDialogueGenerator>();
        context.Services.AddTransient<IPracticeItemGenerator, ChineseWritingGenerator>();
        context.Services.AddTransient<IPracticeItemGenerator, EnglishWritingGenerator>();
    }
}
