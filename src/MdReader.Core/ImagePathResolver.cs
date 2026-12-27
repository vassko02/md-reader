using System.Security;

namespace MdReader;

/// <summary>Decides which local files the preview may load: pictures under the document's own folder.</summary>
public static class ImagePathResolver
{
    public const long MaxImageSize = 50 * 1024 * 1024;

    private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".gif"] = "image/gif",
        [".webp"] = "image/webp",
        [".bmp"] = "image/bmp",
        [".svg"] = "image/svg+xml",
        [".ico"] = "image/x-icon",
        [".avif"] = "image/avif",
    };

    public static (string Path, string ContentType)? Resolve(string? documentPath, string? relative)
    {
        if (documentPath is null || string.IsNullOrWhiteSpace(relative) || relative.Any(char.IsControl)
            || relative.Contains(':') || Path.IsPathRooted(relative))
        {
            return null;
        }

        try
        {
            var root = Path.GetDirectoryName(Path.GetFullPath(documentPath))!;
            var full = Path.GetFullPath(Path.Combine(root, relative));
            if (!IsInside(root, full) || !ContentTypes.TryGetValue(Path.GetExtension(full), out var contentType))
            {
                return null;
            }

            return IsPlainPath(root, full) && File.Exists(full) && new FileInfo(full).Length <= MaxImageSize
                ? (full, contentType)
                : null;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or ArgumentException
            or NotSupportedException or SecurityException)
        {
            return null;
        }
    }

    public static bool IsInside(string root, string path)
    {
        // A drive root keeps its separator, every other folder needs one added.
        var prefix = Path.EndsInDirectorySeparator(root) ? root : root + Path.DirectorySeparatorChar;
        return path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// True when nothing below the folder is a symbolic link or junction. A link may point to a
    /// network share, and merely opening it would send the user's credentials there. So each
    /// component is inspected itself, from the top, before anything looks through it.
    /// </summary>
    private static bool IsPlainPath(string root, string full)
    {
        var current = root;
        foreach (var part in Path.GetRelativePath(root, full).Split(Path.DirectorySeparatorChar))
        {
            current = Path.Combine(current, part);
            var item = new FileInfo(current);
            var attributes = item.Attributes;
            var missing = (int)attributes == -1;
            // Cloud placeholders are reparse points too, but they have no link target.
            if (missing || (attributes.HasFlag(FileAttributes.ReparsePoint) && item.LinkTarget is not null))
            {
                return false;
            }
        }

        return true;
    }
}
