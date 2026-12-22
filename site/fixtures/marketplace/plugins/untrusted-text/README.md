# untrusted-text

The site must show this page as text. Nothing here may run, and nothing may load from another host.

<!-- A hidden comment for an AI model. The visitor must see it. -->

<script>document.title = 'raw script ran';</script>

<img src="https://images.example.com/raw.png" alt="raw image" onerror="document.title = 'raw image ran'">

## Links

- [A script link](javascript:document.title='link-ran')
- [A data link](data:text/html,<p>data</p>)
- [A relative link](docs/details.md)
- [A link to a part of this page](#wide-table)
- [A normal link](https://example.com/)

## Image

![A picture from another host](https://images.example.com/picture.png)

## Wide table

| Column 1 | Column 2 | Column 3 | Column 4 | Column 5 | Column 6 | Column 7 | Column 8 | Column 9 | Column 10 |
|---|---|---|---|---|---|---|---|---|---|
| first_long_value | second_long_value | third_long_value | fourth_long_value | fifth_long_value | sixth_long_value | seventh_long_value | eighth_long_value | ninth_long_value | tenth_long_value |
