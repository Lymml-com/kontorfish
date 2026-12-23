using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class TransactionPositionTests
{
    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public void Reads_back_the_position_it_hands_out(bool upcoming, bool opening)
    {
        var position = new TransactionPosition(
            upcoming,
            new DateOnly(2026, 12, 31),
            opening,
            new DateTimeOffset(2026, 12, 23, 18, 30, 1, TimeSpan.Zero).AddTicks(1_234_560),
            Guid.Parse("0f8fad5b-d9cb-469f-a165-70867728950e"));

        Assert.True(TransactionPosition.TryParse(position.ToString(), out var read));

        Assert.Equal(position, read);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("t.2026-12-31.n.1798741801123456")]
    [InlineData("x.2026-12-31.n.1798741801123456.0f8fad5bd9cb469fa16570867728950e")]
    [InlineData("t.2026-12-31.x.1798741801123456.0f8fad5bd9cb469fa16570867728950e")]
    [InlineData("t.31.12.2026.n.1798741801123456.0f8fad5bd9cb469fa16570867728950e")]
    [InlineData("t.2026-02-30.n.1798741801123456.0f8fad5bd9cb469fa16570867728950e")]
    [InlineData("t.2026-12-31.n.-1.0f8fad5bd9cb469fa16570867728950e")]
    [InlineData("t.2026-12-31.n.999999999999999999.0f8fad5bd9cb469fa16570867728950e")]
    [InlineData("t.2026-12-31.n.1798741801123456.not-a-guid")]
    [InlineData("t.2026-12-31.n.1798741801123456.0f8fad5bd9cb469fa16570867728950e.more")]
    public void Rejects_what_it_never_hands_out(string? value)
    {
        Assert.False(TransactionPosition.TryParse(value, out _));
    }

    [Fact]
    public void A_full_part_continues_after_its_last_transaction()
    {
        var loaded = Enumerable.Range(1, TransactionPosition.PartSize + 1).ToList();

        var (part, more) = TransactionPosition.Split(loaded, PositionOf);

        Assert.Equal(Enumerable.Range(1, 50), part);
        Assert.Equal(PositionOf(50).ToString(), more);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(50)]
    public void A_part_without_more_has_nowhere_to_continue(int count)
    {
        var loaded = Enumerable.Range(1, count).ToList();

        var (part, more) = TransactionPosition.Split(loaded, PositionOf);

        Assert.Equal(loaded, part);
        Assert.Null(more);
    }

    private static TransactionPosition PositionOf(int day) =>
        new(false, new DateOnly(2026, 1, day % 28 + 1), false, DateTimeOffset.UnixEpoch, Guid.Empty);
}
