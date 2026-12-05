
type TestNode = {
  id: string;
  name: string;
  group: string;
};

type TestLink = {
  source: string;
  target: string;
  label: string;
};

export function generateTestGraph() {
  const startTime = performance.now();

  const nodes: TestNode[] = [];
  const links: TestLink[] = [];

  const groups = [
    "Supplier",
    "Factory",
    "Port",
    "Product",
    "Risk"
  ];

  // Generate 1,000 nodes
  for (let i = 0; i < 1000; i++) {
    nodes.push({
      id: `N${i}`,
      name: `Entity ${i}`,
      group: groups[i % groups.length]
    });
  }

  // Generate 2,000 relationships
  for (let i = 0; i < 1000; i++) {
    links.push({
      source: `N${i}`,
      target: `N${(i + 1) % 1000}`,
      label: "CONNECTED_TO"
    });

    links.push({
      source: `N${i}`,
      target: `N${(i + 7) % 1000}`,
      label: "RELATED_TO"
    });
  }

  const endTime = performance.now();

  console.log("PERFORMANCE TEST RESULTS");
  console.table([{
    totalNodes: nodes.length,
    totalRelationships: links.length,
    generationTimeMs: Number(
      (endTime - startTime).toFixed(2)
    )
  }]);

  return { nodes, links };
}
