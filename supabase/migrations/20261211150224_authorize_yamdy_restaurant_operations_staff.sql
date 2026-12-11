-- Bind the approved Yamdy Operations staff to their existing, verified Auth identities.
insert into private.restaurant_operations_staff (user_id)
select id
from auth.users
where lower(email) in ('ahmad.agha@yamdy.net', 'ahmed.atif@koinz.app')
  and email_confirmed_at is not null
on conflict (user_id) do nothing;
