---
spiritual:
wife:
kids:
friend:
learn:
create:
exercise:
reading: false
writing: false
planning: false
---

<div data-timeline="{{date:DDD}}"></div>

> ```dataviewjs
> const today = dv.date('{{date:YYYY-MM-DD}}')
> ```

> ```base
> formulas:
>   on_this_day: if(date(file.name).month == "{{DATE:MM}}", if(date(file.name).day == "{{DATE:DD}}", if(date(file.name).year != "{{DATE:YYYY}}", "True", "False"), "False"), "False")
> ```
