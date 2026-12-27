namespace MdReader;

public static class AtomicFile
{
    /// <summary>
    /// Writes to a temporary file next to the target and then swaps them, so that a failure can
    /// never leave a half written document behind.
    /// </summary>
    public static void Write(string path, byte[] bytes)
    {
        var full = Path.GetFullPath(path);
        var target = File.Exists(full) ? File.ResolveLinkTarget(full, returnFinalTarget: true)?.FullName ?? full : full;
        var exists = File.Exists(target);
        if (exists && File.GetAttributes(target).HasFlag(FileAttributes.ReadOnly))
        {
            throw new UnauthorizedAccessException("The file is read-only.");
        }

        var temporary = Path.Combine(Path.GetDirectoryName(target)!, $".{Guid.NewGuid():N}.mdreader.tmp");
        try
        {
            using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write))
            {
                stream.Write(bytes);
                stream.Flush(flushToDisk: true);
            }

            if (exists)
            {
                File.Replace(temporary, target, destinationBackupFileName: null, ignoreMetadataErrors: true);
            }
            else
            {
                File.Move(temporary, target);
            }
        }
        finally
        {
            // If a failed swap left the target missing, the temporary file is the only copy: keep it.
            if (File.Exists(temporary) && (!exists || File.Exists(target)))
            {
                File.Delete(temporary);
            }
        }
    }
}
