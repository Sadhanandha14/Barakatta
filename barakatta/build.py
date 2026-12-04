# Joins src/page.html, src/logic.js and src/net.js into index.html
s = open('src/page.html').read()
l = open('src/logic.js').read()
n = open('src/net.js').read()
open('index.html', 'w').write(s.replace('/*INCLUDE_NET*/', n).replace('/*INCLUDE_LOGIC*/', l))
print('built index.html')
