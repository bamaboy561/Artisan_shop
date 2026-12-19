\pset format unaligned
\pset tuples_only on
\echo '== ORDER'
select row_to_json(o) from "Order" o where id='cmxte00j000026eupgrsd0izt';
\echo '== ITEMS'
select row_to_json(i) from "OrderItem" i where "orderId"='cmxte00j000026eupgrsd0izt';
\echo '== USERS'
select json_build_object('id',u.id,'email',u.email,'first',u."firstName",'last',u."lastName",'phone',u.phone,'role',r.name,'created',u."createdAt",'deleted',u."deletedAt") from "User" u join "Role" r on r.id=u."roleId" where u.id in (select "userId" from "Order" where id='cmxte00j000026eupgrsd0izt' union select "managerId" from "Order" where id='cmxte00j000026eupgrsd0izt');
\echo '== NOTES'
select row_to_json(n) from "ManagerNote" n where "orderId"='cmxte00j000026eupgrsd0izt' or "entityId"='cmxte00j000026eupgrsd0izt';
\echo '== EVENTS'
select row_to_json(e) from "OperationEvent" e where "entityId"='cmxte00j000026eupgrsd0izt' order by "createdAt";
\echo '== LOYALTY'
select row_to_json(l) from "LoyaltyTransaction" l where "orderId"='cmxte00j000026eupgrsd0izt';
\echo '== SOURCE REQUEST'
select json_build_object('id',q.id,'number',q.number,'status',q.status,'type',q.type,'name',q."contactName",'created',q."createdAt") from "Request" q where q.id=(select "sourceRequestId" from "Order" where id='cmxte00j000026eupgrsd0izt');
\echo '== DELIVERY'
select row_to_json(d) from "DeliveryMethod" d where id=(select "deliveryMethodId" from "Order" where id='cmxte00j000026eupgrsd0izt');
\echo '== PROMO'
select json_build_object('id',p.id,'name',p.name) from "Promotion" p where id=(select "appliedPromotionId" from "Order" where id='cmxte00j000026eupgrsd0izt');
\echo '== ORDERS NEARBY'
select json_build_object('id',o.id,'number',o.number,'status',o.status,'name',o."contactName",'phone',o."contactPhone",'total',o.total,'user',o."userId",'mgr',o."managerId",'key',o."clientKey",'created',o."createdAt",'items',(select count(*) from "OrderItem" i where i."orderId"=o.id)) from "Order" o where o."createdAt" between '2026-12-18 12:00' and '2026-12-19 04:00' order by o."createdAt";
\echo '== NOTIFICATIONS NEARBY'
select json_build_object('ch',n.channel,'st',n.status,'title',n.title,'msg',left(n.message,400),'created',n."createdAt") from "Notification" n where n."createdAt" between '2026-12-18 19:20' and '2026-12-18 19:50' order by n."createdAt";
\echo '== EVENTS NEARBY'
select json_build_object('type',e."entityType",'id',e."entityId",'ev',e."eventType",'title',e.title,'actor',e."actorName",'created',e."createdAt") from "OperationEvent" e where e."createdAt" between '2026-12-18 19:20' and '2026-12-18 19:50' order by e."createdAt";
