using H.Abp.Application.Contracts;
using H.Education.Application.Contracts;
using H.Util.Base;
using Volo.Abp.Application.Services;

namespace H.Education.Application.Services;

public class EssayLibraryAppService : ApplicationService, IEssayLibraryAppService
{
    public Task<BaseOutput<List<EssaySampleDto>>> GetListAsync(EssayLibraryQueryDto input)
    {
        var keyword = input.Keyword?.Trim();

        var items = EssaySampleCatalog.All
            .Where(x => x.Subject == input.Subject)
            .Where(x => input.Stage is null || x.Stage == input.Stage)
            .Where(x => string.IsNullOrWhiteSpace(keyword)
                        || x.Title.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                        || x.Theme.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                        || x.Genre.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                        || x.Content.Contains(keyword, StringComparison.OrdinalIgnoreCase))
            .ToList();

        return Task.FromResult(new BaseOutput<List<EssaySampleDto>>(items));
    }
}
