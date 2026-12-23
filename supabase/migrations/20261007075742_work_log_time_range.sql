-- Keep legacy duration-only records intact; new entries retain both clock times.
alter table public.work_logs
  add column if not exists start_time time,
  add column if not exists end_time time;

alter table public.work_logs
  add constraint work_logs_time_range_check check (
    (start_time is null and end_time is null)
    or (start_time is not null and end_time is not null
      and start_time <> end_time
      and extract(second from start_time) = 0
      and extract(second from end_time) = 0
      and start_time < time '24:00' and end_time < time '24:00'
      and hours = round((
        extract(epoch from (end_time - start_time))
        + case when end_time < start_time then 86400 else 0 end
      ) / 3600, 2))
  );
