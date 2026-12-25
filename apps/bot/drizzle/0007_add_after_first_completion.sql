ALTER TABLE `competitions` ADD `after_first_completion_ms` integer CHECK (`after_first_completion_ms` is null or `after_first_completion_ms` > 0);
