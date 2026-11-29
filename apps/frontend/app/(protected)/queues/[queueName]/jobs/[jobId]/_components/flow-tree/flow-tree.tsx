"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { JobStateDot } from "../../../../../_components/job-state-dot/job-state-dot.tsx";
import { jobStateLabels } from "../../../../../_utilities/job-states.ts";
import { jobHref } from "../../../../../_utilities/queue-routes.ts";

import type { FlowNode } from "../../../../../_types/job-queue.ts";

export interface FlowTreeProps {
  root: FlowNode;
  currentJobId: string;
  currentQueueName: string;
}

interface FlowTreeNodeProps {
  node: FlowNode;
  currentJobId: string;
  currentQueueName: string;
  collapsedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

/** Job ids are only unique within a queue. */
function flowNodeKey(node: FlowNode) {
  return `${node.queueName}:${node.id}`;
}

/** The node's queue and ID, linked to its job unless Riven doesn't know its queue. */
function FlowNodeLabel({
  node,
  isCurrent,
}: {
  node: FlowNode;
  isCurrent: boolean;
}) {
  const label = (
    <>
      {node.queueName} <span className="text-muted-foreground">#{node.id}</span>
    </>
  );

  // Riven can't open a job in a queue it doesn't know
  if (node.queueKnown === false) {
    return <span className="font-mono text-xs break-words">{label}</span>;
  }

  return (
    <Link
      href={jobHref(node.queueName, node.id)}
      aria-current={isCurrent ? "page" : undefined}
      className="font-mono text-xs break-words hover:underline"
    >
      {label}
    </Link>
  );
}

function FlowTreeNode({
  node,
  currentJobId,
  currentQueueName,
  collapsedIds,
  onToggle,
}: FlowTreeNodeProps) {
  const nodeKey = flowNodeKey(node);
  const isCurrent =
    node.id === currentJobId && node.queueName === currentQueueName;
  const isExpanded = !collapsedIds.has(nodeKey);
  const label = `${node.queueName} #${node.id}`;
  // Riven sends a node's first children only, and counts the rest
  const hasChildren = node.children.length > 0 || node.hiddenChildCount > 0;

  return (
    <li>
      <div
        className={
          isCurrent
            ? "bg-primary/10 ring-primary/40 flex items-start gap-2 rounded-lg px-2 py-1.5 ring-1"
            : "flex items-start gap-2 px-2 py-1.5"
        }
      >
        {hasChildren ? (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${label}`}
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-5.5 shrink-0 items-center justify-center rounded-md"
            onClick={() => {
              onToggle(nodeKey);
            }}
          >
            <ChevronRight
              aria-hidden="true"
              className={isExpanded ? "size-3.5 rotate-90" : "size-3.5"}
            />
          </button>
        ) : (
          <span aria-hidden="true" className="size-5.5 shrink-0" />
        )}
        <span className="mt-2 flex">
          <JobStateDot state={node.state} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <FlowNodeLabel node={node} isCurrent={isCurrent} />
          <span className="text-muted-foreground text-xs">
            {jobStateLabels[node.state]}
            {isCurrent ? " · this job" : ""}
            {node.failureIgnoredByParent
              ? " · parent ignored this failure"
              : ""}
          </span>
        </div>
      </div>
      {hasChildren && isExpanded ? (
        <ul className="ml-4 flex flex-col gap-0.5">
          {node.children.map((child) => (
            <FlowTreeNode
              key={flowNodeKey(child)}
              node={child}
              currentJobId={currentJobId}
              currentQueueName={currentQueueName}
              collapsedIds={collapsedIds}
              onToggle={onToggle}
            />
          ))}
          {node.hiddenChildCount > 0 ? (
            <li className="text-muted-foreground py-1.5 pl-9.5 text-xs">
              {`+${node.hiddenChildCount.toString()} more`}
            </li>
          ) : null}
        </ul>
      ) : null}
    </li>
  );
}

/** The job's whole flow as a nested list, from the root job. */
export function FlowTree({
  root,
  currentJobId,
  currentQueueName,
}: FlowTreeProps) {
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(
    new Set(),
  );

  const handleToggle = (id: string) => {
    setCollapsedIds((previous) => {
      const next = new Set(previous);

      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });
  };

  return (
    <ul className="flex flex-col gap-0.5">
      <FlowTreeNode
        node={root}
        currentJobId={currentJobId}
        currentQueueName={currentQueueName}
        collapsedIds={collapsedIds}
        onToggle={handleToggle}
      />
    </ul>
  );
}
