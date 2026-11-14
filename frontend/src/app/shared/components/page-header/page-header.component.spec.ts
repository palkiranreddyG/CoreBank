import { TestBed, ComponentFixture } from '@angular/core/testing';
import { PageHeaderComponent } from './page-header.component';

describe('PageHeaderComponent', () => {
  let fixture: ComponentFixture<PageHeaderComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageHeaderComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(PageHeaderComponent);
    fixture.componentRef.setInput('title', 'Dashboard');
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should render the title in an h1', () => {
    const h1 = el.querySelector('h1');
    expect(h1?.textContent?.trim()).toBe('Dashboard');
  });

  it('should render eyebrow when provided', () => {
    fixture.componentRef.setInput('eyebrow', 'Customer');
    fixture.detectChanges();
    expect(el.textContent).toContain('Customer');
  });

  it('should render subtitle when provided', () => {
    fixture.componentRef.setInput('subtitle', 'All your info in one place');
    fixture.detectChanges();
    expect(el.textContent).toContain('All your info in one place');
  });

  it('should not render eyebrow paragraph by default', () => {
    const paras = el.querySelectorAll('p');
    // Only subtitle should be present (and it's empty by default)
    paras.forEach(p => expect(p.textContent?.trim()).toBe(''));
  });
});

