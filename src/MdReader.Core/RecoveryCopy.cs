using System.Text;

namespace MdReader;

/// <summary>Keeps unsaved text when the editor cannot continue.</summary>
public static class RecoveryCopy
{
    private static readonly string DefaultFolder =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "md-reader", "recovery");

    public static string Save(DocumentSession session, string editorText, string? folder = null)
    {
        folder ??= DefaultFolder;
        Directory.CreateDirectory(folder);
        var name = $"{Path.GetFileNameWithoutExtension(session.Name)}-{DateTime.Now:yyyyMMdd-HHmmss}.md";
        var path = Path.Combine(folder, name);
        AtomicFile.Write(path, Encoding.UTF8.GetBytes(LineEndings.Restore(session.Content.Text, editorText)));
        return path;
    }
}
