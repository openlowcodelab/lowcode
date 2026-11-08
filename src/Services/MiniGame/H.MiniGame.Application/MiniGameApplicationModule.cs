using H.MiniGame.EntityFrameworkCore;
using Volo.Abp.Modularity;

namespace H.MiniGame.Application;

[DependsOn(typeof(MiniGameEntityFrameworkCoreModule))]
public class MiniGameApplicationModule : AbpModule
{
}
