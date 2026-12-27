namespace MdReader;

/// <summary>Stops a renderer that keeps crashing from being reloaded for ever.</summary>
public sealed class ReloadBudget(int limit = 3)
{
    private int _used;

    public bool TryTake()
    {
        if (_used >= limit)
        {
            return false;
        }

        _used++;
        return true;
    }
}
