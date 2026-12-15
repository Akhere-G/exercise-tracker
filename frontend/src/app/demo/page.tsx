"use client";
import { demoLoginAction } from "@/src/features/auth/actions";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { useEffect, useState } from "react";

export default function DemoPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<null | string>(null);
  useEffect(() => {
    async function start() {
      const res = await demoLoginAction();
      if (!res.success) {
        setError(res.error ?? "Could not start demo");
        setLoading(false);
      } else {
        setLoading(false);
        redirect("/routines");
      }
    }
    start();
  }, []);

  if (error) {
    return (
      <div className="page flex w-full flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-2xl">Could not start the demo</h1>
        <p role="alert" className="text-muted-foreground">
          {error}
        </p>
        <div className="flex gap-4">
          <a href="/demo" className="underline">
            Try again
          </a>
          <Link href="/">Return home</Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="page text-center justify-center items-center w-full flex flex-col gap-4">
        <h1 className="text-2xl">Loading demo…</h1>
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  return (
    <div className="page text-center justify-center items-center w-full flex flex-col gap-4">
      <h1 className="text-2xl">Starting demo…</h1>
      <Loader2 className="animate-spin" />
    </div>
  );
}
