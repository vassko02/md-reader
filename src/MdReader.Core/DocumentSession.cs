using System.Security.Cryptography;

namespace MdReader;

public enum DiskState { Unchanged, Changed, Missing }

/// <summary>The open document and what is known about its file on disk.</summary>
public sealed class DocumentSession
{
    public const long MaxFileSize = 20 * 1024 * 1024;

    private byte[]? _knownHash;
    private byte[]? _reportedHash;

    public int Id { get; private set; }
    public string? Path { get; private set; }
    public DecodedText Content { get; private set; } = TextFileCodec.Empty;

    public string Name => Path is null ? "Untitled.md" : System.IO.Path.GetFileName(Path);
    public string EditorText => LineEndings.Normalize(Content.Text);
    public string Format => $"{Content.EncodingName} · {LineEndings.Describe(Content.Text)}";

    public bool IsModified(string editorText) => !Content.IsReadOnly && editorText != EditorText;

    public void New()
    {
        Id++;
        Path = null;
        Content = TextFileCodec.Empty;
        _knownHash = _reportedHash = null;
    }

    /// <exception cref="IOException">The file cannot be read or is too large.</exception>
    public void Open(string path)
    {
        var fullPath = System.IO.Path.GetFullPath(path);
        var bytes = ReadBytes(fullPath);
        Content = TextFileCodec.Decode(bytes);
        Path = fullPath;
        _knownHash = SHA256.HashData(bytes);
        _reportedHash = null;
        Id++;
    }

    public DiskState CheckDisk()
    {
        if (Path is null)
        {
            return DiskState.Unchanged;
        }

        if (!File.Exists(Path))
        {
            return DiskState.Missing;
        }

        return HashOnDisk().AsSpan().SequenceEqual(_knownHash) ? DiskState.Unchanged : DiskState.Changed;
    }

    /// <summary>True once for each new version another program writes, so a declined reload is not asked again.</summary>
    public bool TakeExternalChange()
    {
        if (CheckDisk() != DiskState.Changed)
        {
            return false;
        }

        var hash = HashOnDisk();
        if (hash.AsSpan().SequenceEqual(_reportedHash))
        {
            return false;
        }

        _reportedHash = hash;
        return true;
    }

    /// <exception cref="System.Text.EncoderFallbackException">The original encoding cannot store the text.</exception>
    public void Save(string editorText, string targetPath, bool asUtf8 = false)
    {
        var text = LineEndings.Restore(Content.Text, editorText);
        var format = asUtf8 ? TextFileCodec.AsUtf8(Content) : Content;
        var bytes = !asUtf8 && text == Content.Text ? Content.Bytes : TextFileCodec.Encode(text, format);
        var fullPath = System.IO.Path.GetFullPath(targetPath);

        AtomicFile.Write(fullPath, bytes);

        Path = fullPath;
        Content = format with { Text = text, Bytes = bytes, IsReadOnly = Content.IsReadOnly };
        _knownHash = SHA256.HashData(bytes);
    }

    private byte[] HashOnDisk() => SHA256.HashData(ReadBytes(Path!));

    private static byte[] ReadBytes(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        if (stream.Length > MaxFileSize)
        {
            throw new IOException("The file is larger than 20 MB.");
        }

        var bytes = new byte[stream.Length];
        stream.ReadExactly(bytes);
        return bytes;
    }
}
