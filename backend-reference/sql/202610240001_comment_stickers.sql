begin;
-- A small raster sticker stays inside its existing message row, so private
-- guestbook messages retain their current RLS instead of exposing public files.
create or replace function public.roy_comment_body_valid(value text, text_limit integer)
returns boolean language plpgsql immutable strict set search_path='' as $$
declare parts text[]; image bytea;
begin
 if text_limit not between 1 and 6000 or octet_length(value)>text_limit*4+22080 then return false; end if;
 if char_length(btrim(value)) between 1 and text_limit and position('[roy-sticker:' in value)=0 then return true; end if;
 parts:=regexp_match(value, E'^(.*)\\[roy-sticker:(data:image/webp;base64,[A-Za-z0-9+/]+={0,2})\\]$', 's');
 if parts is null or (parts[1]<>'' and right(parts[1],1)<>chr(10)) or char_length(btrim(parts[1]))>text_limit or char_length(parts[2])>22000 or position('[roy-sticker:' in parts[1])>0 then return false; end if;
 image:=decode(substring(parts[2] from 24),'base64');
 return octet_length(image)>=12 and substring(image from 1 for 4)=decode('52494646','hex') and substring(image from 9 for 4)=decode('57454250','hex');
exception when others then return false;
end $$;
revoke all on function public.roy_comment_body_valid(text,integer) from public;
grant execute on function public.roy_comment_body_valid(text,integer) to anon,authenticated;
alter table public.roy_top_comments drop constraint if exists roy_top_comments_body_check;
alter table public.roy_top_comments add constraint roy_top_comments_body_check check(public.roy_comment_body_valid(body,2000));
alter table public.roy_photo_messages drop constraint if exists roy_photo_messages_message_check;
alter table public.roy_photo_messages add constraint roy_photo_messages_message_check check(public.roy_comment_body_valid(message,6000));
alter table public.roy_photo_replies drop constraint if exists roy_photo_replies_message_check;
alter table public.roy_photo_replies add constraint roy_photo_replies_message_check check(public.roy_comment_body_valid(message,6000));
commit;
