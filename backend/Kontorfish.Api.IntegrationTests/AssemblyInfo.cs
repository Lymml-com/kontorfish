using Kontorfish.Api.IntegrationTests;

// The tests share one app and its database, and every AppHost writes the same migration bundle.
// One collection for the whole assembly makes the tests run one at a time.
[assembly: CollectionBehavior(CollectionBehavior.CollectionPerAssembly)]
[assembly: AssemblyFixture(typeof(SharedApp))]
