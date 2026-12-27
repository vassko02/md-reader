namespace MdReader;

public static class LinkPolicy
{
    private const int MaxLength = 4096;

    /// <summary>Only web and mail addresses may be handed to the system, never files or other protocols.</summary>
    public static Uri? AllowedExternal(string url) =>
        url.Length <= MaxLength
        && !url.Any(char.IsControl)
        && Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeMailto)
            ? uri
            : null;
}
