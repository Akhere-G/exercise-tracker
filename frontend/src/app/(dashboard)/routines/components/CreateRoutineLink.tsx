"use client";
import { track } from "@/src/features/analytics/utils";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/src/components/ui/button";

export default function CreateRoutineLink() {
  return (
    <Button asChild variant="outline">
      <Link
        href="/routines/create"
        onClick={() => track("click_create_routine")}
      >
        <Plus aria-hidden="true" />
        New routine
      </Link>
    </Button>
  );
}
