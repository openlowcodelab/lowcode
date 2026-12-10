using H.Abp.Application.Contracts;
using H.Util.Base;

namespace H.Education.Application.Contracts;

public interface IEssayLibraryAppService : IAppService
{
    Task<BaseOutput<List<EssaySampleDto>>> GetListAsync(EssayLibraryQueryDto input);
}
