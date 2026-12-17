"use client";
import { RegisterSchema, registerSchema } from "@/src/features/auth/schema";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/card";
import { Button } from "@/src/components/ui/button";
import { FormInput } from "@/src/components/ui/formInput";
import { yupResolver } from "@hookform/resolvers/yup";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { registerAction } from "../../../features/auth/actions";
import { getFailureReason, track } from "@/src/features/analytics/utils";
import { DemoLoginButton } from "@/src/features/auth/components/DemoLoginButton";

export default function Register() {
  const [errorMessages, setErrorMessage] = useState<Record<string, string>>({
    username: "",
    email: "",
    password: "",
    general: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();
  const { register, formState, handleSubmit } = useForm({
    resolver: yupResolver(registerSchema),
  });

  const onSubmit = async (formState: RegisterSchema) => {
    setIsSubmitting(true);
    setErrorMessage({
      username: "",
      email: "",
      password: "",
      general: "",
    });
    try {
      const formattedData = {
        ...formState,
        email: formState.email.toLowerCase(),
      };

      const response = await registerAction(formattedData);

      if (!response.success) {
        track("register_failed", { reason: getFailureReason(response) });
        setErrorMessage((prev) => ({
          ...prev,
          general: response.error ?? "Sorry... Something went wrong.",
        }));
      } else {
        track("register");
        router.push("/routines");
      }
    } catch {
      track("register_failed", { reason: "exception" });
      setErrorMessage((prev) => ({
        ...prev,
        general: "Sorry... Something went wrong.",
      }));
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <div className="page">
      <Card>
        <CardHeader>
          <CardTitle className="mb-2">
            <h1 className="text-2xl">Create account</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form className="form" onSubmit={handleSubmit(onSubmit)}>
            {errorMessages.general && (
              <p role="alert" className="text-error">
                {errorMessages.general}
              </p>
            )}
            <FormInput
              id="username"
              label="Username"
              {...register("username")}
              error={
                formState.errors.username?.message ?? errorMessages.username
              }
            />
            <FormInput
              id="email"
              label="Email"
              {...register("email")}
              error={formState.errors.email?.message ?? errorMessages.email}
            />
            <FormInput
              id="password"
              type="password"
              label="Password"
              {...register("password")}
              error={
                formState.errors.password?.message ?? errorMessages.password
              }
            />
            <FormInput
              id="checkPassword"
              type="password"
              label="Repeat password"
              {...register("repeatPassword")}
              error={formState.errors.repeatPassword?.message}
            />
            <div>
              <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0 accent-primary"
                  {...register("termsAccepted")}
                />
                <span>
                  I agree to the <Link href="/terms">Terms of Use</Link> and{" "}
                  <Link href="/privacy">Privacy Policy</Link>.
                </span>
              </label>
              {formState.errors.termsAccepted?.message && (
                <p role="alert" className="mt-1 text-sm text-error">
                  {formState.errors.termsAccepted.message}
                </p>
              )}
            </div>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating account..." : "Create account"}
            </Button>
            <DemoLoginButton variant="secondary" />
            <Link href="/login">Log in instead</Link>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
