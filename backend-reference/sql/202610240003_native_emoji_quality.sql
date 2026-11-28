begin;
-- Retain native Memoji pixels; cap each encoded image at 256 KiB and each
-- message at 1 MiB of image data. Text limits and RLS remain unchanged.
-- Keep the previous suffix format readable; do not change permissions or RLS.
create or replace function public.roy_comment_body_valid(value text, text_limit integer)
returns boolean language plpgsql immutable strict set search_path='' as $$
declare item text[]; image bytea; remainder text:=value; count_images integer:=0; image_size integer:=0;
begin
 if text_limit not between 1 and 6000 or octet_length(value)>text_limit*4+1050624 then return false; end if;
 for item in select regexp_matches(value, E'\\[roy-(?:emoji|sticker):(data:image/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2})\\]', 'g') loop
  count_images:=count_images+1; image_size:=image_size+char_length(item[1]);
  if count_images>12 or image_size>1048576 or char_length(item[1])>262144 then return false; end if;
  image:=decode(split_part(item[1],',',2),'base64');
  if item[1] like 'data:image/png;%' then
   if substring(image from 1 for 8)<>decode('89504e470d0a1a0a','hex') then return false; end if;
  elsif octet_length(image)<12 or substring(image from 1 for 4)<>decode('52494646','hex') or substring(image from 9 for 4)<>decode('57454250','hex') then return false; end if;
 end loop;
 remainder:=regexp_replace(value,E'\\[roy-(?:emoji|sticker):data:image/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}\\]',chr(65532),'g');
 return position('[roy-emoji:' in remainder)=0 and position('[roy-sticker:' in remainder)=0 and char_length(btrim(remainder)) between 1 and text_limit;
exception when others then return false;
end $$;
commit;
