using H.AI.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Volo.Abp.AutoMapper;
using Volo.Abp.Modularity;

namespace H.AI.Application;

[DependsOn(
    typeof(AIEntityFrameworkCoreModule),
    typeof(AbpAutoMapperModule)
)]
public class AIApplicationModule : AbpModule
{
    public override void ConfigureServices(ServiceConfigurationContext context)
    {
        var configuration = context.Services.GetConfiguration();

        Configure<AbpAutoMapperOptions>(options =>
        {
            options.AddMaps<AIApplicationModule>();
        });

        context.Services.AddScoped<LLMProviderFactory>();

        // 语音合成：没配 AI:Speech 时用代码里的默认模型与音色
        context.Services.Configure<AiSpeechOptions>(configuration.GetSection(AiSpeechOptions.SectionName));
        context.Services.AddTransient<AiSpeechService>();
    }
}
