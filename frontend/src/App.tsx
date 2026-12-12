import React, { useEffect, useState } from "react";
import { forensicApi } from "./api/client";
import type { AuthSession, ForensicCase, PipelineState } from "./types/forensic";
import { CaseLoginPage } from "./pages/CaseLoginPage";
import { IngestWizardPage } from "./pages/IngestWizardPage";
import { WorkbenchPage } from "./pages/WorkbenchPage";

export const App: React.FC = () => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeCase, setActiveCase] = useState<ForensicCase | null>(null);
  const [pipeline, setPipeline] = useState<PipelineState | undefined>(undefined);

  const handleLogout = () => {
    forensicApi.setToken(null);
    setActiveCase(null);
    setPipeline(undefined);
    setSession(null);
  };

  // If the backend rejects our session mid-app (401), bounce to sign-in
  // instead of leaving the console in a stuck unauthorized state.
  useEffect(() => {
    forensicApi.onUnauthorized(() => {
      setActiveCase(null);
      setPipeline(undefined);
      setSession(null);
    });
    return () => forensicApi.onUnauthorized(null);
  }, []);

  if (!session) {
    return <CaseLoginPage onAuthenticated={(s) => setSession(s)} />;
  }

  if (!activeCase) {
    return (
      <IngestWizardPage
        officer={session.officer}
        onOpenCase={(c, p) => {
          setActiveCase(c);
          setPipeline(p);
        }}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <WorkbenchPage
      activeCase={activeCase}
      initialPipeline={pipeline}
      officer={session.officer}
      onBackToIngest={() => setActiveCase(null)}
      onLogout={handleLogout}
    />
  );
};

export default App;
