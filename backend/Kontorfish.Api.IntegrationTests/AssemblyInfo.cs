// Each test boots its own AppHost, which builds and writes the same migration bundle.
// One collection for the whole assembly makes the tests run one at a time.
[assembly: CollectionBehavior(CollectionBehavior.CollectionPerAssembly)]
