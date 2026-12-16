namespace CMS.API.Repositories;

/// <summary>A menu group or item among its siblings, which sort by DisplayOrder, then pkid.</summary>
public sealed record MenuPlace(int Pkid, int DisplayOrder);

public static class MenuOrder
{
    /// <summary>
    /// Moves a row one place up or down and returns the rows whose DisplayOrder changes, with the new value; none at the
    /// edge. The rows keep the values they have, given out again in the new order. Values are raised only where equal
    /// ones would leave the old order.
    /// </summary>
    /// <param name="siblings">Every sibling, in menu order, the moved row included.</param>
    public static IReadOnlyList<MenuPlace> Move(IReadOnlyList<MenuPlace> siblings, int pkid, bool up)
    {
        var rows = siblings.ToList();
        var from = rows.FindIndex(r => r.Pkid == pkid);
        var to = up ? from - 1 : from + 1;
        if (to < 0 || to >= rows.Count)
            return [];

        var places = rows.Select(r => r.DisplayOrder).ToList();
        (rows[from], rows[to]) = (rows[to], rows[from]);
        // An equal value is enough only after a smaller pkid.
        for (var i = 1; i < rows.Count; i++)
            places[i] = Math.Max(places[i], places[i - 1] + (rows[i - 1].Pkid < rows[i].Pkid ? 0 : 1));
        return rows.Zip(places, (row, place) => row with { DisplayOrder = place }).Except(siblings).ToList();
    }
}
