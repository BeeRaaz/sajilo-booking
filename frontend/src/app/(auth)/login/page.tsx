import type { Metadata } from "next";
import Link from "next/link";

import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, created } = await searchParams;

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Log in</h1>

      {created === "1" ? (
        <p
          role="status"
          className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900 dark:bg-green-950 dark:text-green-200"
        >
          Your account is ready. Please log in.
        </p>
      ) : null}

      <LoginForm next={typeof next === "string" ? next : undefined} />

      <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        New here?{" "}
        <Link href="/signup" className="font-medium underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
