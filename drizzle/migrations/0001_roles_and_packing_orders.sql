CREATE TYPE public.app_role AS ENUM ('admin', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE POLICY "roles: read own" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "roles: admin insert" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "roles: admin delete" ON public.user_roles FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid());

CREATE POLICY "profiles: admin select" ON public.profiles FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.assign_default_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_default_role AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.assign_default_role();

INSERT INTO public.user_roles (user_id, role) SELECT id, 'user' FROM auth.users ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) SELECT id, 'admin' FROM auth.users WHERE email = 'emviemsalva@gmail.com' ON CONFLICT DO NOTHING;

CREATE TABLE public.packing_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL,
  assigned_to uuid NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  mop text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'packed')),
  packed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX packing_orders_assigned_idx ON public.packing_orders (assigned_to, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.packing_orders TO authenticated;
GRANT ALL ON public.packing_orders TO service_role;
ALTER TABLE public.packing_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "orders: admin all" ON public.packing_orders FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND created_by = auth.uid());
CREATE POLICY "orders: assignee read" ON public.packing_orders FOR SELECT TO authenticated
  USING (assigned_to = auth.uid());

CREATE OR REPLACE FUNCTION public.set_order_packed(_order_id uuid, _packed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.packing_orders
     SET status = CASE WHEN _packed THEN 'packed' ELSE 'pending' END,
         packed_at = CASE WHEN _packed THEN now() ELSE NULL END
   WHERE id = _order_id
     AND (assigned_to = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_order_packed(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_order_packed(uuid, boolean) TO authenticated;