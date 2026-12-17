"""Validate the installed desktop add-on without a network or user Python packages."""
import json
import runpy
from pathlib import Path
import sys
from contextlib import closing
import tempfile


def check(directory):
    import defusedxml.minidom
    import docx
    import lxml.etree
    import matplotlib
    import numpy
    import openpyxl
    import pandas
    import pdf2image
    import pdfplumber
    import pptx
    import pypdf
    import pypdfium2
    import pytesseract
    import six
    import xlrd
    import xlsxwriter
    import yaml
    from PIL import Image
    from reportlab.pdfgen.canvas import Canvas

    matplotlib.use('Agg')
    import matplotlib.pyplot as plt

    text = '璇玑离线测试'
    doc = docx.Document()
    doc.add_paragraph(text)
    word = directory / '测试.docx'
    doc.save(word)
    assert docx.Document(word).paragraphs[0].text == text
    book = directory / '测试.xlsx'
    pandas.DataFrame({'合计': [2, 3]}).to_excel(book, index=False, engine='xlsxwriter')
    sheet = openpyxl.load_workbook(book)
    sheet.active['A4'] = '=SUM(A2:A3)'
    sheet.save(book)
    assert openpyxl.load_workbook(book).active['A4'].value == '=SUM(A2:A3)'
    assert pandas.read_excel(book, nrows=2).sum().iloc[0] == 5
    deck = pptx.Presentation()
    deck.slides.add_slide(deck.slide_layouts[0]).shapes.title.text = text
    slides = directory / '测试.pptx'
    deck.save(slides)
    assert pptx.Presentation(slides).slides[0].shapes.title.text == text
    pdf = directory / '测试.pdf'
    canvas = Canvas(str(pdf))
    canvas.drawString(50, 100, 'Offline PDF check')
    canvas.save()
    assert len(pypdf.PdfReader(pdf).pages) == 1
    with pdfplumber.open(pdf) as document:
        assert 'Offline PDF check' in document.pages[0].extract_text()
    with closing(pypdfium2.PdfDocument(pdf)) as document:
        image = document[0].render().to_pil()
        assert image.width > 0
    convert = runpy.run_path(str(Path(__file__).with_name('convert_pdf_to_images.py')))['convert']
    convert(str(pdf), str(directory))
    Image.open(directory / 'page_1.png').verify()
    plt.plot(numpy.arange(3))
    plt.savefig(directory / 'chart.png')
    plt.close()
    Image.open(directory / 'chart.png').verify()
    print('OK: Word, Excel, PowerPoint, PDF, charts, images, XML and YAML')


if __name__ == '__main__':
    manifest = json.loads(Path(__file__).with_name('manifest.json').read_text())
    if sys.version_info[:2] != (3, 11):
        raise RuntimeError('Expected bundled CPython 3.11')
    print(manifest['target'], sys.executable, flush=True)
    with tempfile.TemporaryDirectory() as folder:
        check(Path(folder))
