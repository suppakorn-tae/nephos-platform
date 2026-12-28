"use client";
import { NodesView } from "./nodes-view";
import { useNodes } from "./use-nodes";
export default function NodesPage() { return <NodesView owner={useNodes()} />; }
