namespace Kontorfish.Api.Common.Endpoints;

/// <summary>
/// Implemented once per slice. Every implementation is found at startup and mapped under <c>/api</c>,
/// so adding a slice never means editing a central list.
/// </summary>
public interface IEndpoint
{
    void MapEndpoint(IEndpointRouteBuilder app);
}
