import { BrandSignupForm } from "@/features/brands/components/brand-signup-form";

export default function BrandSignupPage() {
  return (
    <div className="mx-auto w-full max-w-3xl py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Create Your Brand Account</h1>
        <p className="text-muted-foreground mt-1">
          Sign up to start working with creators on Eggflame.
        </p>
      </div>
      <BrandSignupForm />
    </div>
  );
}
