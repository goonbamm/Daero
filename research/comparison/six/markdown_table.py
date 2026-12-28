"""Small Markdown table builder shared by the three result archives."""


def table(header, rows):
    names = header.split("|")

    def line(values):
        return "| " + " | ".join(map(str, values)) + " |"

    out = [line(names), line(["---", *(["---:"] * (len(names) - 1))])]
    for row in rows:
        assert len(row) == len(names)
        out.append(line(row))
    return "\n".join(out)
