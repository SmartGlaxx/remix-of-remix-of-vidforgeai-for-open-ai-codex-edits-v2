insert into storage.buckets (id, name, public)
values ('speech', 'speech', true)
on conflict (id) do nothing;
