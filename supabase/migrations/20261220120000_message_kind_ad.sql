-- The ad-slot invitation sends an advertising inquiry to the team inbox (the owner, 20.12): a fourth message kind.
alter type public.message_kind add value if not exists 'ad';
