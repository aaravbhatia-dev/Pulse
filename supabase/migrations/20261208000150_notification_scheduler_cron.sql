create extension if not exists pg_cron;
select cron.schedule('studyfit-notifications', '*/15 * * * *', 'select private.run_notification_scheduler()');
