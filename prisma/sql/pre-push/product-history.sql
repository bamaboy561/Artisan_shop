-- Install after the product schema. No historical edits are inferred.
CREATE TABLE IF NOT EXISTS "ProductChange" (
 id bigserial PRIMARY KEY, batch text NOT NULL, pid text NOT NULL,
 sku text NOT NULL, title text NOT NULL, field text NOT NULL,
 prior jsonb NOT NULL, result jsonb NOT NULL, actor text NOT NULL, origin text NOT NULL,
 at_time timestamptz NOT NULL DEFAULT clock_timestamp(), reversed text,
 UNIQUE(batch,pid,field)
);
CREATE INDEX IF NOT EXISTS product_change_field ON "ProductChange"(pid,field,id DESC);
CREATE INDEX IF NOT EXISTS product_change_recent ON "ProductChange"(at_time DESC);

CREATE OR REPLACE FUNCTION artisan_child_state(p text, k text) RETURNS jsonb LANGUAGE sql VOLATILE AS $$
 SELECT coalesce(CASE
 WHEN k='photos' THEN (SELECT jsonb_agg(jsonb_build_object('url',url,'alt',alt,'sortOrder',"sortOrder") ORDER BY "sortOrder",id) FROM "ProductImage" WHERE "productId"=p)
 WHEN k='kit' THEN (SELECT jsonb_agg(jsonb_build_object('componentProductId',"componentProductId",'quantity',quantity,'sortOrder',"sortOrder") ORDER BY "sortOrder","componentProductId") FROM "ProductBundleItem" WHERE "bundleProductId"=p)
 ELSE (SELECT jsonb_agg(jsonb_build_object('value',value,'sortOrder',"sortOrder") ORDER BY "sortOrder",id) FROM "ProductAttribute" WHERE "productId"=p AND name=substr(k,6)) END,'[]'::jsonb)
$$;

CREATE OR REPLACE FUNCTION artisan_record_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 b text:=coalesce(nullif(current_setting('artisan.batch',true),''),'tx-'||txid_current());
 a text:=coalesce(nullif(current_setting('artisan.actor',true),''),'system');
 src text:=coalesce(nullif(current_setting('artisan.origin',true),''),'Система');
 p text; keyname text; v jsonb; r jsonb; t jsonb;
BEGIN
 IF TG_TABLE_NAME='Product' THEN
  IF TG_OP='UPDATE' THEN
   v:=to_jsonb(OLD); r:=to_jsonb(NEW);
   INSERT INTO "ProductChange"(batch,pid,sku,title,field,prior,result,actor,origin)
   SELECT b,NEW.id,NEW.sku,NEW.name,e.key,v->e.key,e.value,a,src FROM jsonb_each(r) e
   WHERE e.key NOT IN ('updatedAt','createdAt','id') AND v->e.key IS DISTINCT FROM e.value
   ON CONFLICT(batch,pid,field) DO UPDATE SET result=excluded.result;
  ELSE
   t:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
   INSERT INTO "ProductChange"(batch,pid,sku,title,field,prior,result,actor,origin)
   VALUES(b,t->>'id',t->>'sku',t->>'name',TG_OP,coalesce(to_jsonb(OLD),'null'),coalesce(to_jsonb(NEW),'null'),a,src);
  END IF;
 ELSE
  -- Capture both sides when an attribute is renamed or a relation is moved.
  FOR p,keyname IN SELECT DISTINCT coalesce(j->>'productId',j->>'bundleProductId'),
     CASE TG_TABLE_NAME WHEN 'ProductImage' THEN 'photos' WHEN 'ProductBundleItem' THEN 'kit' ELSE 'spec:'||(j->>'name') END
     FROM unnest(ARRAY[to_jsonb(OLD),to_jsonb(NEW)]) j WHERE j IS NOT NULL LOOP
   v:=artisan_child_state(p,keyname);
   IF TG_WHEN='BEFORE' THEN
    INSERT INTO "ProductChange"(batch,pid,sku,title,field,prior,result,actor,origin)
    SELECT b,p,x.sku,x.name,keyname,v,v,a,src FROM "Product" x WHERE x.id=p
    ON CONFLICT(batch,pid,field) DO NOTHING;
   ELSE
    UPDATE "ProductChange" SET result=v WHERE batch=b AND pid=p AND field=keyname;
   END IF;
  END LOOP;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER artisan_log_product AFTER INSERT OR UPDATE OR DELETE ON "Product"
 FOR EACH ROW EXECUTE FUNCTION artisan_record_change();
DO $$
DECLARE n text;
BEGIN
 FOREACH n IN ARRAY ARRAY['ProductImage','ProductAttribute','ProductBundleItem'] LOOP
 EXECUTE format('CREATE OR REPLACE TRIGGER artisan_before BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION artisan_record_change()',n);
 EXECUTE format('CREATE OR REPLACE TRIGGER artisan_after AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION artisan_record_change()',n);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION artisan_revert(b text, only_id text, expected integer) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
 h "ProductChange"%ROWTYPE; live jsonb; n integer:=0; target text:=current_setting('artisan.batch');
BEGIN
 IF target IS NULL OR target='' OR target=b OR expected<1 THEN RAISE EXCEPTION 'invalid operation'; END IF;
 FOR h IN SELECT * FROM "ProductChange" WHERE batch=b AND (only_id='' OR id::text=only_id)
  AND prior<>result AND reversed IS NULL ORDER BY pid,id FOR UPDATE LOOP
  IF h.origin IN ('Система','Резерв заказа','Отмена','Отмена проверки','Отмена остатков')
   OR EXISTS(SELECT FROM "ProductChange" WHERE batch=b AND pid=h.pid AND field IN ('INSERT','DELETE'))
   THEN RAISE EXCEPTION 'read only'; END IF;
  SELECT to_jsonb(x) INTO live FROM "Product" x WHERE id=h.pid FOR UPDATE;
  IF live IS NULL OR EXISTS(SELECT FROM "ProductChange" WHERE pid=h.pid AND id>h.id AND field IN (h.field,'DELETE','INSERT')
    AND prior<>result AND reversed IS NULL AND origin<>'Отмена') THEN RAISE EXCEPTION 'stale'; END IF;
  IF h.field IN ('kit','photos') OR left(h.field,5)='spec:' THEN
   IF artisan_child_state(h.pid,h.field)<>h.result THEN RAISE EXCEPTION 'stale'; END IF;
   IF h.field='photos' THEN
    DELETE FROM "ProductImage" WHERE "productId"=h.pid;
    INSERT INTO "ProductImage"(id,"productId",url,alt,"sortOrder") SELECT gen_random_uuid()::text,h.pid,x.url,x.alt,x."sortOrder" FROM jsonb_to_recordset(h.prior) x(url text,alt text,"sortOrder" integer);
   ELSIF h.field='kit' THEN
    DELETE FROM "ProductBundleItem" WHERE "bundleProductId"=h.pid;
    INSERT INTO "ProductBundleItem"(id,"bundleProductId","componentProductId",quantity,"sortOrder","updatedAt") SELECT gen_random_uuid()::text,h.pid,x."componentProductId",x.quantity,x."sortOrder",now() FROM jsonb_to_recordset(h.prior) x("componentProductId" text,quantity integer,"sortOrder" integer);
   ELSE
    DELETE FROM "ProductAttribute" WHERE "productId"=h.pid AND name=substr(h.field,6);
    INSERT INTO "ProductAttribute"(id,"productId",name,value,"sortOrder") SELECT gen_random_uuid()::text,h.pid,substr(h.field,6),x.value,x."sortOrder" FROM jsonb_to_recordset(h.prior) x(value text,"sortOrder" integer);
   END IF;
   UPDATE "Product" SET "updatedAt"=clock_timestamp() WHERE id=h.pid;
  ELSE
   IF live->h.field IS DISTINCT FROM h.result OR h.field IN ('id','updatedAt','createdAt') THEN RAISE EXCEPTION 'stale'; END IF;
   EXECUTE format('UPDATE "Product" SET %1$I=(jsonb_populate_record(NULL::"Product",jsonb_build_object($1::text,$2::jsonb))).%1$I, "updatedAt"=clock_timestamp() WHERE id=$3',h.field)
    USING h.field,h.prior,h.pid;
  END IF;
  UPDATE "ProductChange" SET reversed=target WHERE id=h.id;
  n:=n+1;
 END LOOP;
 IF n<>expected THEN RAISE EXCEPTION 'history changed'; END IF;
 RETURN n;
END $$;