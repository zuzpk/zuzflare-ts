import { Suspense } from "react";
import { fetchAuthConfig, fetchCurrentUser } from "../api/auth";
import AuthWrapper from "./wrapper";

async function AuthLayoutContent({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [currentUser, authConfig] = await Promise.all([
    fetchCurrentUser(),
    fetchAuthConfig(),
  ]);

  return (
    <AuthWrapper currentUser={currentUser} authConfig={authConfig}>
      {children}
    </AuthWrapper>
  );
}

const RootLayout = ({ children }: Readonly<{ children: React.ReactNode }>) => {
  return (
    <Suspense fallback={null}>
      <AuthLayoutContent>{children}</AuthLayoutContent>
    </Suspense>
  );
};

export default RootLayout;