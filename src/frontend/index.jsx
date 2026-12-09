/**
 * ContractSage panel — Jira issue panel + project page (UI Kit 2).
 *
 * One resource (`main`) serves both modules in manifest.yml.
 * The user pastes Solidity code OR a public GitHub repo URL, clicks
 * Audit, and gets a findings table; each finding can become a Jira
 * issue with one click (severity → priority, evidence in the
 * description). "Load DemoVault" fills in the demo contract so a
 * judge can see 2 High + 1 Medium findings in seconds.
 *
 * All audit logic runs in the resolver (src/resolvers/index.ts); this
 * file only renders state and calls it via `invoke` from @forge/bridge.
 */
import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  CodeBlock,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  TextArea,
  Textfield,
  useProductContext,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const DEMO_CONTRACT = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// DemoVault: a small vault with three real findings for the demo.
// Expected audit result: 2 High (reentrancy, unprotected rescue)
// + 1 Medium (unchecked low-level call).
contract DemoVault {
    mapping(address => uint256) public balances;
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    function deposit() public payable {
        balances[msg.sender] += msg.value;
    }

    function withdraw(uint256 amount) public {
        require(balances[msg.sender] >= amount, "insufficient");
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent, "transfer failed");
        balances[msg.sender] -= amount;
    }

    function rescue() public {
        payable(owner).transfer(address(this).balance);
    }

    function emergencyCall(address target, bytes memory data) public onlyOwner {
        target.call(data);
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }
}
`;

const SEVERITY_LOZENGE = {
  Critical: "danger",
  High: "warning",
  Medium: "information",
  Low: "neutral",
};

function App() {
  const context = useProductContext();
  const [source, setSource] = useState("");
  const [filename, setFilename] = useState("Contract.sol");
  const [repoUrl, setRepoUrl] = useState("");
  const [projectKey, setProjectKey] = useState("");
  const [report, setReport] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [creatingId, setCreatingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createdIssues, setCreatedIssues] = useState({});

  // Restore the most recent audit and the project key from context.
  useEffect(() => {
    const issueKey = context?.extension?.issue?.key;
    const ctxProject = context?.extension?.project?.key;
    if (ctxProject) {
      setProjectKey(ctxProject);
    } else if (issueKey) {
      setProjectKey(issueKey.split("-")[0]);
    }
    invoke("list-findings", { minSeverity: "Low" })
      .then((res) => {
        if (res?.ok && res.hasAudit && res.findings?.length) {
          setReport({
            target: res.target,
            timestamp: res.timestamp,
            counts: res.counts,
            findings: res.findings,
          });
        }
      })
      .catch(() => {
        // No stored audit yet — the panel simply starts empty.
      });
  }, [context]);

  const runAudit = async () => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const res = await invoke("audit-contract", {
        source: source.trim() || undefined,
        filename: filename.trim() || "Contract.sol",
        repoUrl: repoUrl.trim() || undefined,
      });
      if (!res?.ok) {
        setError(res?.error || "Audit failed.");
        return;
      }
      setReport(res.report);
      setSelected(res.report.findings?.[0] || null);
    } catch (e) {
      setError(e?.message || "Audit failed.");
    } finally {
      setLoading(false);
    }
  };

  const createIssue = async (finding) => {
    if (!projectKey.trim()) {
      setError("Enter a Jira project key (e.g. KAN) to create issues.");
      return;
    }
    setError("");
    setCreatingId(finding.id);
    try {
      const res = await invoke("create-issue", {
        findingId: finding.id,
        projectKey: projectKey.trim().toUpperCase(),
      });
      if (!res?.ok) {
        setError(res?.error || "Could not create the issue.");
        return;
      }
      setCreatedIssues((prev) => ({ ...prev, [finding.id]: res.key }));
      setNotice(`Jira issue ${res.key} created for ${finding.id}.`);
    } catch (e) {
      setError(e?.message || "Could not create the issue.");
    } finally {
      setCreatingId(null);
    }
  };

  const siteUrl = context?.siteUrl;

  return (
    <Stack space="space.200">
      <Heading size="medium">ContractSage Audit</Heading>
      <Text>
        Deterministic Solidity audit — every finding comes from the code,
        with file, line, and evidence. No finding is invented.
      </Text>

      {error ? (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {notice ? (
        <SectionMessage appearance="success" title="Done">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}

      <Label labelFor="project-key">Jira project key</Label>
      <Textfield
        id="project-key"
        value={projectKey}
        onChange={(e) => setProjectKey(e.target.value)}
        placeholder="KAN"
        width="small"
      />
      <Label labelFor="source">Solidity source — paste one .sol file</Label>
      <TextArea
        id="source"
        value={source}
        onChange={(e) => setSource(e.target.value)}
        placeholder={"pragma solidity ^0.8.0;\n\ncontract MyVault {\n    // ...\n}"}
        minimumRows={10}
        isMonospaced
      />
      <Label labelFor="repo-url">
        …or a public GitHub repo URL (up to 20 .sol files)
      </Label>
      <Textfield
        id="repo-url"
        value={repoUrl}
        onChange={(e) => setRepoUrl(e.target.value)}
        placeholder="https://github.com/owner/repo"
      />
      <Text>
        Fill in either the code or the repo URL — repo wins if both are
        filled. Or load the demo contract to see findings instantly.
      </Text>
      <Inline space="space.100">
        <Button
          appearance="primary"
          onClick={runAudit}
          isDisabled={loading || (!source.trim() && !repoUrl.trim())}
        >
          {loading ? "Auditing…" : "Audit"}
        </Button>
        <Button
          onClick={() => {
            setSource(DEMO_CONTRACT);
            setFilename("DemoVault.sol");
            setRepoUrl("");
            setError("");
          }}
          isDisabled={loading}
        >
          Load DemoVault
        </Button>
        <Button
          appearance="subtle"
          onClick={() => {
            setSource("");
            setRepoUrl("");
            setReport(null);
            setSelected(null);
            setError("");
            setNotice("");
          }}
          isDisabled={loading}
        >
          Clear
        </Button>
      </Inline>

      {loading ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text>Auditing…</Text>
        </Inline>
      ) : null}

      {report ? (
        <Stack space="space.200">
          <Inline space="space.100" alignBlock="center">
            <Text>
              {report.counts.total} finding
              {report.counts.total === 1 ? "" : "s"} in {report.target}
            </Text>
            <Lozenge appearance="danger" isBold>
              Critical {report.counts.Critical}
            </Lozenge>
            <Lozenge appearance="warning" isBold>
              High {report.counts.High}
            </Lozenge>
            <Lozenge appearance="information" isBold>
              Medium {report.counts.Medium}
            </Lozenge>
            <Lozenge appearance="neutral" isBold>
              Low {report.counts.Low}
            </Lozenge>
          </Inline>

          <DynamicTable
            head={{
              cells: [
                { key: "sev", content: "Severity" },
                { key: "id", content: "ID" },
                { key: "title", content: "Finding" },
                { key: "loc", content: "Location" },
                { key: "actions", content: "" },
              ],
            }}
            rows={report.findings.map((f) => ({
              key: f.id,
              isHighlighted: selected?.id === f.id,
              cells: [
                {
                  key: "sev",
                  content: (
                    <Lozenge appearance={SEVERITY_LOZENGE[f.severity]}>
                      {f.severity}
                    </Lozenge>
                  ),
                },
                { key: "id", content: <Text>{f.id}</Text> },
                { key: "title", content: <Text>{f.title}</Text> },
                {
                  key: "loc",
                  content: (
                    <Text>
                      {f.file}:{f.line}
                    </Text>
                  ),
                },
                {
                  key: "actions",
                  content: (
                    <Inline space="space.100">
                      <Button
                        appearance="subtle"
                        onClick={() => setSelected(f)}
                      >
                        Details
                      </Button>
                      <Button
                        onClick={() => createIssue(f)}
                        isDisabled={creatingId === f.id}
                      >
                        {createdIssues[f.id]
                          ? createdIssues[f.id]
                          : creatingId === f.id
                            ? "Creating…"
                            : "Create issue"}
                      </Button>
                    </Inline>
                  ),
                },
              ],
            }))}
            emptyView={
              <EmptyState
                header="No findings"
                description="The detectors found nothing to flag in the scanned source."
              />
            }
          />

          {selected ? (
            <Box padding="space.200">
              <Stack space="space.100">
                <Heading size="small">
                  {selected.id} — {selected.title}
                </Heading>
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={SEVERITY_LOZENGE[selected.severity]}>
                    {selected.severity}
                  </Lozenge>
                  <Badge appearance="primary">{selected.detector}</Badge>
                  <Text>
                    {selected.file}:{selected.line}
                  </Text>
                </Inline>
                <Text>{selected.description}</Text>
                <CodeBlock
                  text={selected.snippet}
                  language="solidity"
                  showLineNumbers
                />
                <Text>
                  <Strong>Recommendation:</Strong> {selected.recommendation}
                </Text>
                <Inline space="space.100" alignBlock="center">
                  <Button
                    appearance="primary"
                    onClick={() => createIssue(selected)}
                    isDisabled={creatingId === selected.id}
                  >
                    {createdIssues[selected.id]
                      ? `Issue ${createdIssues[selected.id]} created`
                      : creatingId === selected.id
                        ? "Creating…"
                        : "Create Jira issue"}
                  </Button>
                  {createdIssues[selected.id] && siteUrl ? (
                    <Link
                      href={`${siteUrl}/browse/${createdIssues[selected.id]}`}
                      openNewTab
                    >
                      Open {createdIssues[selected.id]}
                    </Link>
                  ) : null}
                </Inline>
              </Stack>
            </Box>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(<App />);
