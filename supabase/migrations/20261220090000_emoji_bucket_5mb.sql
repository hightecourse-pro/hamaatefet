-- The emoji of the week may carry an animated GIF (the owner, 20.12): the picture limit goes from 2MB to 5MB.
update storage.buckets set file_size_limit = 5242880 where id = 'emoji';
