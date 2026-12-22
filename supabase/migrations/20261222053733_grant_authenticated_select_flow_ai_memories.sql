-- SECURITY INVOKER search RPCs need table SELECT. RLS still restricts
-- each authenticated caller to rows where user_id = auth.uid().
GRANT SELECT ON TABLE public.flow_ai_memories TO authenticated;
