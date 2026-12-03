-- Phase 6: Remote MCP OAuth 2.1 PKCE & Token RLS Defense-in-Depth
ALTER TABLE IF EXISTS public.mcp_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.mcp_authorization_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.mcp_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_tokens_workspace_owner_select" ON public.mcp_tokens;
CREATE POLICY "mcp_tokens_workspace_owner_select"
  ON public.mcp_tokens
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = mcp_tokens.workspace_id
        AND w.owner_user_id = auth.uid()
    )
  );
