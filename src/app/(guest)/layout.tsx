import { Suspense } from "react";
import { fetchAuthConfig } from "../api/auth";
import Wrapper, { AuthConfigSync } from "./wrapper";

async function GuestAuthConfig() {
  const authConfig = await fetchAuthConfig();
  return <AuthConfigSync authConfig={authConfig} />;
}

const RootLayout = ({ children }: Readonly<{ children: React.ReactNode }>) => {
  return (
    <Wrapper>
      <Suspense fallback={null}>
        <GuestAuthConfig />
      </Suspense>
      {children}
    </Wrapper>
  );
};

export default RootLayout;