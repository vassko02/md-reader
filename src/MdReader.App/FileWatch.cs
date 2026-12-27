using System.IO;

namespace MdReader;

/// <summary>Reports that the followed file may have been changed by another program.</summary>
internal sealed class FileWatch(Action changed) : IDisposable
{
    private FileSystemWatcher? _watcher;

    public void Follow(string? path)
    {
        Dispose();
        if (path is null || Path.GetDirectoryName(path) is not { } folder || !Directory.Exists(folder))
        {
            return;
        }

        try
        {
            _watcher = new FileSystemWatcher(folder, Path.GetFileName(path));
            _watcher.Changed += (_, _) => changed();
            _watcher.Created += (_, _) => changed();
            _watcher.Renamed += (_, _) => changed();
            _watcher.EnableRaisingEvents = true;
        }
        catch (Exception exception) when (exception is IOException or ArgumentException or UnauthorizedAccessException)
        {
            // Some network folders cannot be watched; activating the window and saving still check the file.
            Dispose();
        }
    }

    public void Dispose()
    {
        _watcher?.Dispose();
        _watcher = null;
    }
}
