import { sortRoutes } from '../src/framework/openapi.spec.loader';
import { expect } from 'chai';

describe('url sorter', () => {
  it('should sort dynamic leafs after static leafs', async () => {
    const urls = asRouteMetadatas(['/my/:id', '/my/path']);
    const expected = ['/my/path', '/my/:id'];

    urls.sort(sortRoutes);

    expect(urls[0].expressRoute).to.equal(expected[0]);
    expect(urls[1].expressRoute).to.equal(expected[1]);
  });

  it('should sort dynamic inner paths after static inner paths', async () => {
    const urls = asRouteMetadatas([
      '/my/:id/test',
      '/my/path/test',
      '/a/:b/c/:d',
      '/a/:b/c/d',
    ]);
    const expected = [
      '/a/:b/c/d',
      '/a/:b/c/:d',
      '/my/path/test',
      '/my/:id/test',
    ];

    urls.sort(sortRoutes);

    expect(urls[0].expressRoute).to.equal(expected[0]);
    expect(urls[1].expressRoute).to.equal(expected[1]);
    expect(urls[2].expressRoute).to.equal(expected[2]);
    expect(urls[3].expressRoute).to.equal(expected[3]);
  });

  it('should sort static segments before dynamic ones regardless of param names', async () => {
    const urls = asRouteMetadatas([
      '/endpoint/:app/:refType/:refId',
      '/endpoint/:app/:uuid/download',
    ]);

    urls.sort(sortRoutes);

    expect(urls.map((u) => u.expressRoute)).to.deep.equal([
      '/endpoint/:app/:uuid/download',
      '/endpoint/:app/:refType/:refId',
    ]);
  });
});

describe('url sorter ignores parameter names', () => {
  const sorted = (urls: string[]) =>
    asRouteMetadatas(urls)
      .sort(sortRoutes)
      .map((u) => u.expressRoute);

  it('keeps static leafs before dynamic leafs with any parameter name', () => {
    expect(sorted(['/a/:x', '/a/static'])).to.deep.equal([
      '/a/static',
      '/a/:x',
    ]);
    expect(sorted(['/a/:z', '/a/static'])).to.deep.equal([
      '/a/static',
      '/a/:z',
    ]);
  });

  it('orders the same whatever the parameter names are', () => {
    const route = (a: string, b: string, c: string) => [
      `/e/:${a}/:${b}/:${c}`,
      `/e/:${a}/:${b}/download`,
      `/e/:${a}/fixed/:${c}`,
    ];
    const expected = (a: string, b: string, c: string) => [
      `/e/:${a}/fixed/:${c}`,
      `/e/:${a}/:${b}/download`,
      `/e/:${a}/:${b}/:${c}`,
    ];
    for (const [a, b, c] of [
      ['a', 'b', 'c'],
      ['z', 'y', 'x'],
      ['id', 'id', 'id'],
    ]) {
      expect(sorted(route(a, b, c))).to.deep.equal(expected(a, b, c));
    }
  });

  it('ignores quoted parameter names', () => {
    expect(
      sorted([
        '/e/:"app-id"/:"ref-type"/:"ref-id"',
        '/e/:"app-id"/:"uuid.v4"/download',
        '/e/:"app-id"/fixed',
      ]),
    ).to.deep.equal([
      '/e/:"app-id"/fixed',
      '/e/:"app-id"/:"uuid.v4"/download',
      '/e/:"app-id"/:"ref-type"/:"ref-id"',
    ]);
  });

  it('ignores parameter names that are not at the start of a segment', () => {
    expect(
      sorted(["/People\\(':name'\\)", "/People\\(':x'\\)/z"]),
    ).to.deep.equal(["/People\\(':x'\\)/z", "/People\\(':name'\\)"]);
  });

  it('does not treat an escaped colon as a parameter', () => {
    expect(sorted(['/a/:b', '/a/\\:b'])).to.deep.equal(['/a/\\:b', '/a/:b']);
  });

  it('puts longer routes first when one is a prefix of the other', () => {
    expect(sorted(['/a/:x', '/a/:y/b', '/a/:z/b/:w'])).to.deep.equal([
      '/a/:z/b/:w',
      '/a/:y/b',
      '/a/:x',
    ]);
  });

  it('keeps ordinary parameters ahead of wildcards with an extension', () => {
    expect(
      sorted(['/files/*file.json', '/files/:id.json', '/files/new.json']),
    ).to.deep.equal([
      '/files/new.json',
      '/files/:id.json',
      '/files/*file.json',
    ]);
    expect(
      sorted(['/files/*"a.b".json', '/files/:id', '/files/*"a.b"']),
    ).to.deep.equal(['/files/*"a.b"', '/files/:id', '/files/*"a.b".json']);
  });

  it('keeps the existing order of whole-segment wildcards', () => {
    expect(sorted(['/files/:id', '/files/*rest'])).to.deep.equal([
      '/files/*rest',
      '/files/:id',
    ]);
    expect(sorted(['/a/*x', '/a/*x/b'])).to.deep.equal(['/a/*x/b', '/a/*x']);
  });

  it('compares routes that differ only by parameter names as equal', () => {
    for (const [a, b] of [
      ['/a/:x/b', '/a/:y/b'],
      ['/a/:"x-1"', '/a/:"y.2"'],
      ['/a/*x', '/a/*y'],
      ['/a/*x.json', '/a/*"y.z".json'],
    ]) {
      const [r1, r2] = asRouteMetadatas([a, b]);
      expect(sortRoutes(r1, r2)).to.equal(0);
      expect(sortRoutes(r2, r1)).to.equal(0);
    }
    expect(sorted(['/a/:y', '/a/:x'])).to.deep.equal(['/a/:y', '/a/:x']);
  });
});

function asRouteMetadatas(urls: string[]) {
  return urls.map((u) => ({
    expressRoute: u,
  }));
}
