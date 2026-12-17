"use client";
import { LoginSchema, loginSchema } from "@/src/features/auth/schema";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/card";
import { Button } from "@/src/components/ui/button";
import { FormInput } from "@/src/components/ui/formInput";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm } from "react-hook-form";
import { loginAction } from "../../../features/auth/actions";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { DemoLoginButton } from "@/src/features/auth/components/DemoLoginButton";
import { getFailureReason, track } from "@/src/features/analytics/utils";

export default function Login() {
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();
  const { register, formState, handleSubmit } = useForm({
    resolver: yupResolver(loginSchema),
  });

  const onSubmit = async (formState: LoginSchema) => {
    setIsSubmitting(true);
    try {
      const formattedData = {
        ...formState,
        email: formState.email.toLowerCase(),
      };
      const response = await loginAction(formattedData);
      if (!response.success) {
        track("login_failed", {
          method: "password",
          reason: getFailureReason(response),
        });
        setErrorMessage(response.error!);
      } else {
        track("login", { method: "password" });
        router.push("/routines");
      }
    } catch {
      track("login_failed", { method: "password", reason: "exception" });
      setErrorMessage("Sorry... Something went wrong.");
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <div className="page">
      <Card>
        <CardHeader>
          <CardTitle className="mb-2">
            <h1 className="text-2xl">Log in</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form className="form" onSubmit={handleSubmit(onSubmit)}>
            {errorMessage && (
              <p role="alert" className="text-error">
                {errorMessage}
              </p>
            )}
            <FormInput
              id="email"
              label="Email"
              {...register("email")}
              error={formState.errors.email?.message}
            />
            <FormInput
              id="password"
              type="password"
              label="Password"
              {...register("password")}
              error={formState.errors.password?.message}
            />
            <Button disabled={isSubmitting}>
              {isSubmitting ? "Logging in..." : "Log in"}
            </Button>
            <DemoLoginButton variant="secondary" />
            <Link href="/register">Create an account</Link>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
